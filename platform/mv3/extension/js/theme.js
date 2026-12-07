/*******************************************************************************

    uBlock Origin Lite - a comprehensive, MV3-compliant content blocker
    Copyright (C) 2014-present Raymond Hill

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

import { dom } from './dom.js';

/******************************************************************************/

// uBlock X Panxcz: the fork ships with an OLED dark-blue theme by default.
// The upstream light theme is intentionally not selected here; the palette
// override lives in css/panxcz-theme.css.
{
    dom.cl.add(dom.html, 'dark');
    dom.cl.remove(dom.html, 'light');
    dom.html.style.colorScheme = 'dark';
}

{
    const mql = self.matchMedia('(hover: hover)');
    const isTouchScreen = mql.matches !== true;
    dom.cl.toggle(dom.html, 'mobile', isTouchScreen);
    dom.cl.toggle(dom.html, 'desktop', isTouchScreen === false);
}
