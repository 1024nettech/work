// ==UserScript==
// @name         检查店铺专用助手
// @namespace    http://tampermonkey.net/
// @version      2026.12.17.091054
// @description  try to take over the world!
// @author       Kay
// @noframes
// @match        *://*/*
// @connect      *
// @grant        unsafeWindow
// @grant        GM_xmlhttpRequest
// @icon         https://aimg8.dlssyht.cn/u/1533835/ueditor/image/767/1533835/1633159205592221.png
// @updateURL    https://1024nettech.github.io/work/html/check_shop/check_shop.user.js
// @downloadURL  https://1024nettech.github.io/work/html/check_shop/check_shop.user.js
// ==/UserScript==

(function () {
    'use strict';

    // Your code here...
    unsafeWindow.GM_xmlhttpRequest = GM_xmlhttpRequest;
    let script = document.createElement("script");
    script.src = "https://1024nettech.github.io/work/html/check_shop/check_shop.js";
    script.type = "module";
    script.async = true;
    document.head.appendChild(script);
})();
// End-28-1012-2026.12.17.091054
