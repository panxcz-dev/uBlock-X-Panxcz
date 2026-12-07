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

// Per-site switches inspired by uBlock Origin's "Block media elements" and
// "Block remote fonts" switches. MV3 cannot inspect requests at runtime, but
// declarativeNetRequest can block resource types per initiator domain, which
// covers the common uBO use case well enough.
//
// Dynamic rules are used instead of session rules because they persist across
// browser restarts on their own. The rule id range starts above
// SPECIAL_RULES_REALM (5,000,000) so the upstream ruleset manager leaves these
// rules alone, and below USER_RULES_BASE_RULE_ID (9,000,000) so they are not
// mistaken for user rules.

import { dnr } from './ext-compat.js';

import {
    localRead, localRemove, localWrite,
} from './ext.js';

/******************************************************************************/

const STORAGE_KEY = 'panxczSiteSwitches';
const RULE_ID_BASE = 7000000;

const SWITCH_TYPES = {
    media: {
        resourceTypes: [ 'media' ],
    },
    fonts: {
        resourceTypes: [ 'font' ],
    },
};

const validHostname = hostname =>
    typeof hostname === 'string' &&
    hostname !== '' &&
    hostname !== 'all-urls';

async function readSwitches() {
    const value = await localRead(STORAGE_KEY);
    return value instanceof Object && value !== null ? value : {};
}

function writeSwitches(switches) {
    if ( Object.keys(switches).length === 0 ) {
        return localRemove(STORAGE_KEY);
    }
    return localWrite(STORAGE_KEY, switches);
}

/******************************************************************************/

// Rebuild the complete set of per-site switch rules from persisted state.
// The number of switches is expected to be small, so a full rebuild is simpler
// and less error-prone than tracking individual rule ids.
async function syncRules() {
    const switches = await readSwitches();
    const rules = [];
    let ruleId = RULE_ID_BASE;
    for ( const [ hostname, entry ] of Object.entries(switches) ) {
        if ( validHostname(hostname) === false ) { continue; }
        if ( entry instanceof Object === false ) { continue; }
        for ( const [ key, details ] of Object.entries(SWITCH_TYPES) ) {
            if ( entry[key] !== true ) { continue; }
            rules.push({
                id: ruleId++,
                priority: 1,
                action: { type: 'block' },
                condition: {
                    initiatorDomains: [ hostname ],
                    resourceTypes: details.resourceTypes,
                },
            });
        }
    }
    let existing = [];
    try {
        existing = await dnr.getDynamicRules();
    } catch {
    }
    const removeRuleIds = existing
        .filter(rule => rule.id >= RULE_ID_BASE && rule.id < RULE_ID_BASE + 100000)
        .map(rule => rule.id);
    try {
        await dnr.updateDynamicRules({ removeRuleIds, addRules: rules });
    } catch {
    }
}

/******************************************************************************/

export async function getSiteSwitches(hostname) {
    const out = { media: false, fonts: false };
    if ( validHostname(hostname) === false ) { return out; }
    const switches = await readSwitches();
    const entry = switches[hostname];
    if ( entry instanceof Object === false ) { return out; }
    if ( entry.media === true ) { out.media = true; }
    if ( entry.fonts === true ) { out.fonts = true; }
    return out;
}

/******************************************************************************/

export async function setSiteSwitch(hostname, key, enabled) {
    if ( validHostname(hostname) === false ) { return; }
    if ( Object.hasOwn(SWITCH_TYPES, key) === false ) { return; }
    const switches = await readSwitches();
    const entry = switches[hostname] instanceof Object
        ? switches[hostname]
        : {};
    if ( enabled === true ) {
        entry[key] = true;
    } else {
        delete entry[key];
    }
    if ( Object.keys(entry).length === 0 ) {
        delete switches[hostname];
    } else {
        switches[hostname] = entry;
    }
    await writeSwitches(switches);
    await syncRules();
    return getSiteSwitches(hostname);
}

/******************************************************************************/

export async function clearSiteSwitches() {
    await localRemove(STORAGE_KEY);
    await syncRules();
}

/******************************************************************************/

// Make sure the persisted switches are reflected in the current set of dynamic
// rules. This also cleans up stale rules left behind by older builds.
export async function restoreSiteSwitches() {
    await syncRules();
}

/******************************************************************************/

// Drop switches for a hostname, used when the user resets everything.
export async function removeSiteSwitches(hostname) {
    const switches = await readSwitches();
    if ( switches[hostname] === undefined ) { return; }
    delete switches[hostname];
    await writeSwitches(switches);
    await syncRules();
}
