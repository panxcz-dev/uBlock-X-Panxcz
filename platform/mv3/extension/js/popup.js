/*******************************************************************************

    uBlock Origin Lite - a comprehensive, MV3-compliant content blocker
    Copyright (C) 2022-present Raymond Hill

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

import { browser, runtime, sendMessage } from './ext.js';
import { dom, qs$ } from './dom.js';
import { i18n$ } from './i18n.js';
import punycode from './punycode.js';

/******************************************************************************/

const popupPanelData = {};
const  currentTab = {};
const tabURL = new URL(runtime.getURL('/'));

/******************************************************************************/

function renderAdminRules() {
    const { disabledFeatures: forbid = [] } = popupPanelData;
    if ( forbid.length === 0 ) { return; }
    dom.body.dataset.forbid = forbid.join(' ');
}

/******************************************************************************/

const BLOCKING_MODE_MAX = 3;

async function setFilteringMode(level, commit = false) {
    const modeSlider = qs$('.filteringModeSlider');
    modeSlider.dataset.level = level;
    if ( qs$('.filteringModeSlider.moving') === null ) {
        dom.text(
            '#filteringModeText > span:nth-of-type(1)',
            i18n$(`filteringMode${level}Name`)
        );
    }
    if ( commit !== true ) { return; }
    dom.cl.add(dom.body, 'busy');
    await commitFilteringMode();
    dom.cl.remove(dom.body, 'busy');
}

async function commitFilteringMode() {
    if ( tabURL.hostname === '' ) { return; }
    const targetHostname = tabURL.hostname;
    const modeSlider = qs$('.filteringModeSlider');
    const afterLevel = parseInt(modeSlider.dataset.level, 10);
    const beforeLevel = parseInt(modeSlider.dataset.levelBefore, 10);
    if ( afterLevel > 1 ) {
        if ( beforeLevel <= 1 ) {
            sendMessage({
                what: 'setPendingFilteringMode',
                tabId: currentTab.id,
                url: tabURL.href,
                hostname: targetHostname,
                beforeLevel,
                afterLevel,
            });
        }
        let granted = false;
        try {
            granted = await browser.permissions.request({
                origins: [ `*://*.${targetHostname}/*` ],
            });
        } catch {
        }
        if ( granted !== true ) {
            setFilteringMode(beforeLevel);
            return;
        }
    }
    dom.text(
        '#filteringModeText > span:nth-of-type(1)',
        i18n$(`filteringMode${afterLevel}Name`)
    );
    const actualLevel = await sendMessage({
        what: 'setFilteringMode',
        hostname: targetHostname,
        level: afterLevel,
    });
    if ( typeof actualLevel === 'number' ) {
        popupPanelData.level = actualLevel;
    }
    if ( popupPanelData.pause instanceof Object ) {
        renderPauseState(undefined);
    }
    if ( actualLevel !== afterLevel ) {
        setFilteringMode(actualLevel);
    }
    if ( actualLevel !== beforeLevel && popupPanelData.autoReload ) {
        const justReload = tabURL.href === currentTab.url;
        self.setTimeout(( ) => {
            if ( justReload ) {
                browser.tabs.reload(currentTab.id);
            } else {
                browser.tabs.update(currentTab.id, { url: tabURL.href });
            }
        }, 437);
    }
}

/******************************************************************************/

let pauseTicker;
let pauseRefreshPending = false;

async function refreshAfterPauseExpiry() {
    if ( pauseRefreshPending ) { return; }
    pauseRefreshPending = true;
    await sendMessage({
        what: 'getPauseState',
        hostname: tabURL.hostname,
    });
    const level = await sendMessage({
        what: 'getFilteringMode',
        hostname: tabURL.hostname,
    });
    if ( typeof level === 'number' ) {
        popupPanelData.level = level;
        setFilteringMode(level);
    }
    renderPauseState(undefined);
    pauseRefreshPending = false;
}

function updatePauseStatus() {
    const pause = popupPanelData.pause;
    if ( pause instanceof Object === false || pause.until <= Date.now() ) {
        dom.cl.remove('#pauseBlocking', 'paused');
        dom.text('#pauseStatus', '');
        if ( pauseTicker !== undefined ) {
            self.clearInterval(pauseTicker);
            pauseTicker = undefined;
        }
        if ( pause instanceof Object ) {
            refreshAfterPauseExpiry();
        }
        return;
    }
    const remaining = Math.max(
        1,
        Math.ceil((pause.until - Date.now()) / 60000)
    );
    const until = new Date(pause.until).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
    });
    dom.text(
        '#pauseStatus',
        `${i18n$('pauseStatusUntil')} ${until} (${remaining} ${i18n$('pauseStatusLeft')})`
    );
}

function renderPauseState(pause) {
    popupPanelData.pause = pause;
    if ( pauseTicker !== undefined ) {
        self.clearInterval(pauseTicker);
        pauseTicker = undefined;
    }
    const panel = qs$('#pauseBlocking');
    if ( panel === null ) { return; }
    const active = pause instanceof Object && pause.until > Date.now();
    dom.cl.toggle(panel, 'paused', active);
    dom.cl.toggle(panel, 'unavailable',
        active === false && popupPanelData.level === 0
    );
    if ( active ) {
        updatePauseStatus();
        pauseTicker = self.setInterval(updatePauseStatus, 1000);
    } else {
        dom.text('#pauseStatus', '');
    }
}

async function pauseBlocking(minutes) {
    if ( tabURL.hostname === '' ) { return; }
    dom.cl.add(dom.body, 'busy');
    const state = await sendMessage({
        what: 'pauseFiltering',
        hostname: tabURL.hostname,
        minutes,
    });
    dom.cl.remove(dom.body, 'busy');
    if ( state instanceof Object === false ) { return; }
    popupPanelData.level = 0;
    setFilteringMode(0);
    renderPauseState(state);
    if ( popupPanelData.autoReload ) {
        browser.tabs.reload(currentTab.id);
    }
}

async function resumeBlocking() {
    if ( tabURL.hostname === '' ) { return; }
    dom.cl.add(dom.body, 'busy');
    const response = await sendMessage({
        what: 'resumeFiltering',
        hostname: tabURL.hostname,
    });
    dom.cl.remove(dom.body, 'busy');
    renderPauseState(undefined);
    if ( response instanceof Object && typeof response.level === 'number' ) {
        popupPanelData.level = response.level;
        setFilteringMode(response.level);
    }
    if ( popupPanelData.autoReload ) {
        browser.tabs.reload(currentTab.id);
    }
}

/******************************************************************************/

function renderSiteSwitches(switches) {
    const panel = qs$('#siteSwitches');
    if ( panel === null ) { return; }
    const state = switches instanceof Object ? switches : {};
    for ( const button of panel.querySelectorAll('button[data-switch]') ) {
        const key = button.dataset.switch;
        dom.cl.toggle(button, 'active', state[key] === true);
        dom.attr(button, 'aria-pressed', state[key] === true ? 'true' : 'false');
    }
}

async function toggleSiteSwitch(key, button) {
    if ( tabURL.hostname === '' ) { return; }
    const enabled = dom.cl.has(button, 'active') !== true;
    dom.cl.toggle(button, 'active', enabled);
    dom.attr(button, 'aria-pressed', enabled ? 'true' : 'false');
    const switches = await sendMessage({
        what: 'setSiteSwitch',
        hostname: tabURL.hostname,
        key,
        enabled,
    });
    if ( switches instanceof Object ) {
        popupPanelData.switches = switches;
        renderSiteSwitches(switches);
    }
    if ( popupPanelData.autoReload ) {
        browser.tabs.reload(currentTab.id);
    }
}

/******************************************************************************/

{
    let mx0 = 0;
    let mx1 = 0;
    let l0 = 0;
    let lMax = 0;
    let timer;

    const move = ( ) => {
        timer = undefined;
        const l1 = Math.min(Math.max(l0 + mx1 - mx0, 0), lMax);
        let level = Math.floor(l1 * BLOCKING_MODE_MAX / lMax);
        if ( qs$('body[dir="rtl"]') !== null ) {
            level = 3 - level;
        }
        const modeSlider = qs$('.filteringModeSlider');
        if ( `${level}` === modeSlider.dataset.level ) { return; }
        dom.text(
            '#filteringModeText > span:nth-of-type(2)',
            i18n$(`filteringMode${level}Name`)
        );
        setFilteringMode(level);
    };

    const moveAsync = ev => {
        if ( timer !== undefined ) { return; }
        mx1 = ev.pageX;
        timer = self.requestAnimationFrame(move);
    };

    const stop = ev => {
        if ( ev.button !== 0 ) { return; }
        const modeSlider = qs$('.filteringModeSlider');
        if ( dom.cl.has(modeSlider, 'moving') === false ) { return; }
        dom.cl.remove(modeSlider, 'moving');
        self.removeEventListener('mousemove', moveAsync, { capture: true });
        self.removeEventListener('mouseup', stop, { capture: true });
        dom.text('#filteringModeText > span:nth-of-type(2)', '');
        commitFilteringMode();
        ev.stopPropagation();
        ev.preventDefault();
        if ( timer !== undefined ) {
            self.cancelAnimationFrame(timer);
            timer = undefined;
        }
    };

    const startSliding = ev => {
        if ( ev.button !== 0 ) { return; }
        const modeButton = qs$('.filteringModeButton');
        if ( ev.currentTarget !== modeButton ) { return; }
        const modeSlider = qs$('.filteringModeSlider');
        if ( dom.cl.has(modeSlider, 'moving') ) { return; }
        modeSlider.dataset.levelBefore = modeSlider.dataset.level;
        mx0 = ev.pageX;
        const buttonRect = modeButton.getBoundingClientRect();
        l0 = buttonRect.left + buttonRect.width / 2;
        const sliderRect = modeSlider.getBoundingClientRect();
        lMax = sliderRect.width - buttonRect.width ;
        dom.cl.add(modeSlider, 'moving');
        self.addEventListener('mousemove', moveAsync, { capture: true });
        self.addEventListener('mouseup', stop, { capture: true });
        ev.stopPropagation();
        ev.preventDefault();
    };

    dom.on('.filteringModeButton', 'mousedown', startSliding);
}

dom.on(
    '.filteringModeSlider',
    'click',
    '.filteringModeSlider span[data-level]',
    ev => {
        const modeSlider = qs$('.filteringModeSlider');
        modeSlider.dataset.levelBefore = modeSlider.dataset.level;
        const span = ev.target;
        const level = parseInt(span.dataset.level, 10);
        setFilteringMode(level, true);
    }
);

/******************************************************************************/

dom.on('#pauseBlocking', 'click', 'button[data-minutes]', ev => {
    if ( ev.isTrusted !== true ) { return; }
    const button = ev.target.closest('button[data-minutes]');
    if ( button === null ) { return; }
    const minutes = parseInt(button.dataset.minutes, 10);
    if ( Number.isFinite(minutes) === false ) { return; }
    pauseBlocking(minutes);
});

dom.on('#resumeBlocking', 'click', ev => {
    if ( ev.isTrusted !== true ) { return; }
    resumeBlocking();
});

dom.on('#siteSwitches', 'click', 'button[data-switch]', ev => {
    if ( ev.isTrusted !== true ) { return; }
    const button = ev.target.closest('button[data-switch]');
    if ( button === null ) { return; }
    toggleSiteSwitch(button.dataset.switch, button);
});

if ( dom.cl.has(dom.html, 'mobile') === false ) {
    dom.on('.filteringModeSlider',
        'mouseenter',
        '.filteringModeSlider span[data-level]',
        ev => {
            const span = ev.target;
            const level = parseInt(span.dataset.level, 10);
            dom.text('#filteringModeText > span:nth-of-type(2)',
                i18n$(`filteringMode${level}Name`)
            );
        }
    );

    dom.on('.filteringModeSlider',
        'mouseleave',
        '.filteringModeSlider span[data-level]',
        ( ) => {
            dom.text('#filteringModeText > span:nth-of-type(2)', '');
        }
    );
}

/******************************************************************************/

dom.on('#gotoMatchedRules', 'click', ev => {
    if ( ev.isTrusted !== true ) { return; }
    if ( ev.button !== 0 ) { return; }
    sendMessage({
        what: 'showMatchedRules',
        tabId: currentTab.id,
    });
});

/******************************************************************************/

dom.on('#gotoReport', 'click', ev => {
    if ( ev.isTrusted !== true ) { return; }
    let url;
    try {
        url = new URL(currentTab.url);
    } catch {
    }
    if ( url === undefined ) { return; }
    const reportURL = new URL(runtime.getURL('/report.html'));
    reportURL.searchParams.set('tabid', currentTab.id);
    reportURL.searchParams.set('url', tabURL.href);
    reportURL.searchParams.set('mode', popupPanelData.level);
    sendMessage({
        what: 'gotoURL',
        url: `${reportURL.pathname}${reportURL.search}`,
    });
});

/******************************************************************************/

dom.on('#gotoDashboard', 'click', ev => {
    if ( ev.isTrusted !== true ) { return; }
    if ( ev.button !== 0 ) { return; }
    runtime.openOptionsPage();
});

/******************************************************************************/

dom.on('#gotoZapper', 'click', ( ) => {
    if ( browser.scripting === undefined ) { return; }
    browser.scripting.executeScript({
        files: [ '/js/scripting/tool-overlay.js', '/js/scripting/zapper.js' ],
        target: { tabId: currentTab.id },
    });
    self.close();
});

/******************************************************************************/

dom.on('#gotoPicker', 'click', ( ) => {
    if ( browser.scripting === undefined ) { return; }
    browser.scripting.executeScript({
        files: [
            '/js/scripting/css-procedural-api.js',
            '/js/scripting/tool-overlay.js',
            '/js/scripting/picker.js',
        ],
        target: { tabId: currentTab.id },
    });
    self.close();
});

/******************************************************************************/

dom.on('#gotoUnpicker', 'click', ( ) => {
    if ( browser.scripting === undefined ) { return; }
    browser.scripting.executeScript({
        files: [
            '/js/scripting/css-procedural-api.js',
            '/js/scripting/tool-overlay.js',
            '/js/scripting/unpicker.js',
        ],
        target: { tabId: currentTab.id },
    });
    self.close();
});

/******************************************************************************/

async function init() {
    const [ tab ] = await browser.tabs.query({
        active: true,
        currentWindow: true,
    });
    if ( tab instanceof Object === false ) { return false; }
    Object.assign(currentTab, tab);

    let url;
    try {
        const strictBlockURL = runtime.getURL('/strictblock.');
        url = new URL(currentTab.url);
        if ( url.href.startsWith(strictBlockURL) ) {
            url = new URL(url.hash.slice(1));
        }
        tabURL.href = url.href || '';
    } catch {
    }
    if ( url === undefined ) { return false; }
    if ( url.hostname === '' ) { return false; }
    if ( /^https?:/.test(url.protocol) === false ) { return false; }

    const response = await sendMessage({
        what: 'popupPanelData',
        origin: url.origin,
        hostname: tabURL.hostname,
    });
    if ( response instanceof Object === false ) { return false; }
    Object.assign(popupPanelData, response);

    renderAdminRules();

    setFilteringMode(popupPanelData.level);
    renderPauseState(popupPanelData.pause);
    renderSiteSwitches(popupPanelData.switches);

    dom.text('#hostname', punycode.toUnicode(tabURL.hostname));

    dom.cl.toggle('#gotoMatchedRules', 'enabled',
        popupPanelData.isSideloaded === true &&
        popupPanelData.developerMode &&
        typeof currentTab.id === 'number' &&
        isNaN(currentTab.id) === false
    );

    const isHTTP = url.protocol === 'http:' || url.protocol === 'https:';
    dom.cl.toggle(dom.root, 'isHTTP', isHTTP);

    dom.cl.toggle('#gotoUnpicker', 'enabled', popupPanelData.hasCustomFilters);

    return true;
}

async function tryInit() {
    try {
        const status = await init();
        if ( status === false ) {
            dom.cl.add(dom.body, 'nodata');
            dom.text('#hostname', i18n$('popupNoWebsite'));
        }
    } catch {
    } finally {
        dom.cl.remove(dom.body, 'loading', 'busy');
    }
}

tryInit();

/******************************************************************************/

