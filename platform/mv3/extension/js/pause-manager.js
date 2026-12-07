/*******************************************************************************

    uBlock X Panxcz - unofficial fork of uBlock Origin Lite
    Copyright (C) 2026-present Panxcz
    Original work Copyright (C) 2022-present Raymond Hill

    This program is free software: you can redistribute it and/or modify
    it under the terms of the GNU General Public License as published by
    the Free Software Foundation, either version 3 of the License, or
    (at your option) any later version.

    This program is distributed in the hope that it will be useful,
    but WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
    GNU General Public License for more details.

    You should have received a copy of the GNU General Public License
    along with this program.  If not, see {http://www.gnu.org/licenses/}.

    Home: https://github.com/gorhill/uBlock
*/

import {
    browser,
    localRead, localRemove, localWrite,
} from './ext.js';

import {
    getDefaultFilteringMode,
    getFilteringMode,
    getFilteringModeDetails,
    setFilteringMode,
    setFilteringModeDetails,
} from './mode-manager.js';

import { broadcastMessage } from './utils.js';

/******************************************************************************/

const STORAGE_KEY = 'panxczPauses';
const ALARM_PREFIX = 'panxczPause:';
const MAX_MINUTES = 24 * 60;
const GLOBAL_HOSTNAME = 'all-urls';

const alarmNameFromHostname = hostname => `${ALARM_PREFIX}${hostname}`;

async function readPauses() {
    const value = await localRead(STORAGE_KEY);
    return value instanceof Object && value !== null ? value : {};
}

function writePauses(pauses) {
    if ( Object.keys(pauses).length === 0 ) {
        return localRemove(STORAGE_KEY);
    }
    return localWrite(STORAGE_KEY, pauses);
}

function pauseStateFromEntry(hostname, entry) {
    return {
        hostname,
        isGlobal: hostname === GLOBAL_HOSTNAME,
        level: entry.level,
        until: entry.until,
        minutes: entry.minutes,
        remaining: Math.max(0, entry.until - Date.now()),
    };
}

/******************************************************************************/

export async function getPauseState(hostname) {
    const pauses = await readPauses();
    const entry = pauses[hostname];
    if ( entry === undefined ) { return; }
    if ( entry.until <= Date.now() ) {
        await resumeFiltering(hostname);
        return;
    }
    return pauseStateFromEntry(hostname, entry);
}

/******************************************************************************/

export async function pauseFiltering(hostname, minutes) {
    if ( typeof hostname !== 'string' || hostname === '' ) { return; }
    const delay = Math.min(Math.max(Math.round(minutes), 1), MAX_MINUTES);
    const pauses = await readPauses();
    const previous = pauses[hostname];
    const isGlobal = hostname === GLOBAL_HOSTNAME;
    const level = previous?.level ?? (
        isGlobal
            ? await getDefaultFilteringMode()
            : await getFilteringMode(hostname)
    );
    // There is nothing to pause when filtering is already off.
    if ( level === 0 ) { return; }
    const until = Date.now() + delay * 60 * 1000;
    const entry = { level, until, minutes: delay };
    // A global pause must restore the exact per-site mode table, otherwise
    // switching the default mode back can drop per-site overrides.
    if ( isGlobal ) {
        entry.snapshot = previous?.snapshot ?? await getFilteringModeDetails(true);
    }
    pauses[hostname] = entry;
    await writePauses(pauses);
    try {
        await browser.alarms.create(alarmNameFromHostname(hostname), { when: until });
    } catch {
    }
    await setFilteringMode(hostname, 0);
    const state = pauseStateFromEntry(hostname, entry);
    broadcastMessage({ panxczPause: state });
    return state;
}

/******************************************************************************/

export async function resumeFiltering(hostname) {
    const pauses = await readPauses();
    const entry = pauses[hostname];
    if ( entry === undefined ) {
        try {
            await browser.alarms.clear(alarmNameFromHostname(hostname));
        } catch {
        }
        return;
    }
    delete pauses[hostname];
    await writePauses(pauses);
    try {
        await browser.alarms.clear(alarmNameFromHostname(hostname));
    } catch {
    }
    if ( entry.snapshot instanceof Object ) {
        await setFilteringModeDetails(entry.snapshot);
    } else {
        await setFilteringMode(hostname, entry.level);
    }
    broadcastMessage({ panxczPause: { hostname, until: 0 } });
    return entry.level;
}

/******************************************************************************/

// Cancel a pause without restoring the old filtering mode. This is used when
// the user explicitly picks a new filtering mode in the popup.
export async function cancelPause(hostname) {
    const pauses = await readPauses();
    if ( pauses[hostname] === undefined ) { return false; }
    delete pauses[hostname];
    await writePauses(pauses);
    try {
        await browser.alarms.clear(alarmNameFromHostname(hostname));
    } catch {
    }
    broadcastMessage({ panxczPause: { hostname, until: 0 } });
    return true;
}

/******************************************************************************/

export async function getPauseStates() {
    const pauses = await readPauses();
    const states = [];
    for ( const [ hostname, entry ] of Object.entries(pauses) ) {
        if ( entry.until <= Date.now() ) {
            await resumeFiltering(hostname);
            continue;
        }
        states.push(pauseStateFromEntry(hostname, entry));
    }
    states.sort((a, b) => a.until - b.until);
    return states;
}

/******************************************************************************/

export async function resumeAllPauses() {
    const pauses = await readPauses();
    for ( const hostname of Object.keys(pauses) ) {
        await resumeFiltering(hostname);
    }
}

/******************************************************************************/

export async function cancelAllPauses() {
    const pauses = await readPauses();
    for ( const hostname of Object.keys(pauses) ) {
        await cancelPause(hostname);
    }
}

/******************************************************************************/

// Re-arm timers after a service worker restart. Chrome may clear alarms when
// the browser is restarted, so the persisted pause entries are the source of
// truth.
export async function restorePauses() {
    const pauses = await readPauses();
    const now = Date.now();
    let touched = false;
    for ( const [ hostname, entry ] of Object.entries(pauses) ) {
        touched = true;
        if ( entry?.until > now ) {
            try {
                await browser.alarms.create(alarmNameFromHostname(hostname), {
                    when: entry.until,
                });
            } catch {
            }
            const level = await getFilteringMode(hostname);
            if ( level !== 0 ) {
                await setFilteringMode(hostname, 0);
            }
            continue;
        }
        await resumeFiltering(hostname);
    }
    return touched;
}

/******************************************************************************/

export async function handlePauseAlarm(name) {
    if ( typeof name !== 'string' ) { return false; }
    if ( name.startsWith(ALARM_PREFIX) === false ) { return false; }
    const hostname = name.slice(ALARM_PREFIX.length);
    if ( hostname === '' ) { return false; }
    await resumeFiltering(hostname);
    return true;
}
