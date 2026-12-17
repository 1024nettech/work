import $ from '../../js/modules/jquery.js';
import { set, get, del, keys } from '../../js/modules/idb-keyval.js';
const url = location.href;

// 在文档上注册按键监听；只有按下指定按键时才调用传入的处理函数。
function onKeyUp(key, callback) {
    $(document).on("keyup", function (event) {
        if (event.key === key) {
            callback();
        }
    });
}

// 创建自定义提示弹窗，并在用户关闭弹窗后执行可选回调。
function myAlert(title, message, callback) {
    if ($('.custom-alert-overlay').length > 0) return;

    const alertHtml = `
        <div class="custom-alert-overlay">
            <div class="custom-alert-card">
                <div class="custom-alert-title">${title}</div>
                <div class="custom-alert-message">${message}</div>
                <button class="custom-alert-btn">好 的</button>
            </div>
        </div>
        `;

    const $alert = $(alertHtml);
    $('body').append($alert);
    setTimeout(() => $alert.addClass('active'), 10);

    $alert.find('.custom-alert-btn').on('click', function () {
        $alert.removeClass('active');

        setTimeout(() => {
            $alert.remove();
            // 等待关闭动画结束后移除弹窗；仅当调用方提供了函数回调时才执行。
            if (typeof callback === 'function') {
                callback();
            }
        }, 300);
    });
}

// 使用用户脚本提供的 GM_xmlhttpRequest 发送请求，并按状态调用成功处理函数。
function sendRequest(url, cookie, method, doSuccess, formData = null) {
    // 构造请求选项；formData 使用键值对象表示，并在 POST 请求中编码为表单数据。
    let options = {
        method: method,
        url: url,
        headers: {},
        onload: function (response) {
            if (response.status === 200) {
                doSuccess(response);
            } else {
                console.error("请求失败, 状态码: " + response.status);
            }
        },
        onerror: function (error) {
            console.error("请求发生错误: ", error);
        }
    };
    if (cookie) {
        options.headers["Cookie"] = cookie;
    }
    if (method.toUpperCase() === "POST" && formData) {
        options.headers["Content-Type"] = "application/x-www-form-urlencoded";
        let urlEncodedData = new URLSearchParams(formData).toString();
        options.data = urlEncodedData;
    }
    if (!cookie) {
        delete options.headers["Cookie"];
    }
    window.GM_xmlhttpRequest(options);
}

// 在店铺产品列表页逐个打开产品详情页，在产品详情页关闭当前窗口。
function openCloseShopProducts() {
    if (!location.href.includes('mshop/product/item')) {
        $('.list .image').each(function () {
            window.open($(this).attr('href'));
        });
    } else if (location.href.includes('mshop/product/item')) {
        window.close();
    }
}

// 请求产品管理页面并解析栏目编号与栏目名称，返回以栏目编号为键的映射。
async function fetchChIdsAndTitles(url) {
    try {
        let response = await fetch(url);
        if (!response.ok) {
            throw new Error(`请求失败, 状态码: ${response.status}`);
        }
        let arrayBuffer = await response.arrayBuffer();
        let decoder = new TextDecoder('gbk');
        let decodedText = decoder.decode(arrayBuffer);
        let parser = new DOMParser();
        let doc = parser.parseFromString(decodedText, 'text/html');
        let anchorElements = doc.querySelectorAll(`a[href*="ch_id="]`);
        let chIdDict = {};
        anchorElements.forEach((anchor) => {
            let chIdMatch = anchor.href.match(/ch_id=(\d+)/);
            if (chIdMatch) {
                let chId = chIdMatch[1];
                let titleElement = anchor.querySelector('.p-tit');
                let title = titleElement ? titleElement.textContent.trim() : '';
                if (title) {
                    chIdDict[chId] = title;
                }
            }
        });
        if (chIdDict) {
            await set('chIds', Object.keys(chIdDict));
        }
        console.log('提取到的产品栏目 ch_id 和标题字典: ', chIdDict);
        return chIdDict;
    } catch (error) {
        console.error('请求失败: ' + error.message);
        return {};
    }
}

// 按主机名查找对应的属性展示规则，同时支持配置域名的子域名；没有匹配项时返回空数组。
function getDisplayPropertyRules(hostname) {
    const matchedHost = Object.keys(displayPropertiesByHostname).find(
        (configuredHost) =>
            hostname === configuredHost || hostname.endsWith(`.${configuredHost}`),
    );
    return matchedHost ? displayPropertiesByHostname[matchedHost] : [];
}

// 解析产品编辑表单中符合站点规则的属性值，过滤禁用或空值控件并去重后生成展示文本。
function extractConfiguredProperties(responseText) {
    const rules = getDisplayPropertyRules(location.hostname);
    if (rules.length === 0) return [];

    const doc = new DOMParser().parseFromString(responseText, 'text/html');
    const form = doc.querySelector('#form1');
    if (!form) return [];

    const properties = [];
    form.querySelectorAll('.tdName').forEach((nameElement) => {
        const name = nameElement.textContent.trim();
        const row = nameElement.closest('tr');
        if (!row) return;

        rules.filter((rule) => name.includes(rule.keyword)).forEach((rule) => {
            const values = [];
            row.querySelectorAll('input, select, textarea').forEach((control) => {
                if (control.disabled) return;

                if (rule.type === 'checkbox' || rule.type === 'radio') {
                    if (!control.matches(`input[type="${rule.type}"]`) || !control.checked) return;
                    const label = control.closest('label');
                    values.push(label ? label.textContent.trim() : control.value);
                } else if (rule.type === 'input') {
                    if (!control.matches('input')) return;
                    if (['checkbox', 'radio', 'hidden', 'button', 'submit', 'reset', 'image', 'file'].includes(control.type)) return;
                    if (control.value.trim()) values.push(control.value.trim());
                } else if (rule.type === 'select' && control.matches('select')) {
                    Array.from(control.selectedOptions).forEach((option) => {
                        if (option.value) values.push(option.textContent.trim());
                    });
                } else if (rule.type === 'textarea' && control.matches('textarea')) {
                    if (control.value.trim()) values.push(control.value.trim());
                } else if (!['checkbox', 'radio', 'input', 'select', 'textarea'].includes(rule.type)) {
                    console.error(`不支持的属性控件类型: ${rule.type}`, rule);
                }
            });

            const uniqueValues = [...new Set(values.filter(Boolean))];
            if (uniqueValues.length > 0) {
                properties.push(`${name.replace(/[：:]\s*$/, '')}: ${uniqueValues.join('、')}`);
            }
        });
    });

    return properties;
}

// 读取产品详情页的关键词与作者元数据，并在关键词有效时显示关键词内容。
function showKeyword() {
    let keyword = $('meta[name=keywords]').attr('content');
    let author = $('meta[name=author]').attr('content');
    if (keyword.includes(author)) {
        $('#keywordx').text('关键词为空');
    } else {
        $('#keywordx').text(keyword);
    }
}

// 扫描产品详情页中的链接、样式、图片和正文关键词，并显示检查结果及悬浮提示。
function checkProduct() {
    // 使用非零编号记录发现的问题类别；提示文字会累加所有扫描到的问题。
    let id = 0;
    let tip = '';
    let keywords = [
        '淘宝',
        '京东',
        '1688',
        '拼多多',
        '苏宁易购',
        '超级工厂',
        '大聚惠',
        '直通车',
        '京东快车',
        '实力商家',
        '放心推',
        '任性付',
        '超级推荐',
        '快车',
        '诚信通',
        '万人团',
        '极物',
        '引力魔方',
        '京东海投',
        '淘工厂',
        '多多进宝',
        '宜品',
        '钻展',
        '海投',
        '跨境专供',
        '拼单',
        '帮客',
        '淘宝客',
        '京东展位',
        '伙拼',
        '砍一刀',
        '易付宝',
        '生意参谋',
        '京挑客',
        '橱窗宝',
        '多多',
        '零售云',
        '聚划算',
        'POP',
        '营效宝',
        '拼购',
        '送装一体',
        '淘金币',
        '京喜',
        '交易勋章',
        '拼小圈',
        '天猫',
        '京东直投',
        '拼团',
        '飞猪',
        '京准通',
        'ocpm',
        '百亿补贴',
        '咚咚',
        '千牛',
        '京豆',
        '天天特卖',
        '京工厂',
        '旺铺',
        '商智',
        '淘气值',
        '慧采',
        '营商宝',
        '工采',
        '旺旺',
        '白条',
        '单品宝',
        '京造',
        '阿里妈妈',
        '京尊达',
        '万象台',
        '限时达',
        '逛逛',
        'plus',
        '三振出局',
        '金榜',
        'dsr',
        '正品保障',
        '亚马逊',
        '速卖通',
        '一件代发',
        '跨店满减',
        '出口',
        '外贸',
        '电商',
        '中国制造网',
        '微商',
        '分销商',
        '平台代理',
        '混批',
        '跨境',
        '深度认证',
        '月发货速度',
        '已售',
        'LAZADA',
        '独立站wish',
        '分期',
        '代发',
    ];
    $('#tipx').text('正在检查中……');
    if ($('.main a').length) {
        id = 1;
        tip += '存在超链接！';
    }
    if ($('.main *[style*=pointer]').length) {
        id = 2;
        tip += '存在非超链接小手！';
    }
    let images = $('.main img');
    for (let i = 0; i < images.length; i++) {
        let src = images.eq(i).attr('src');
        if (!src.includes('.dlssyht.cn/')) {
            id = 3;
            tip += '存在外链图片！';
            break;
        }
    }
    let mainText = $('#siteHeader+div>.content:eq(0)').text();
    mainText =
        $('.breadcrumbs').text() +
        $('.head-box .head-left').text() +
        $('.head-box .head-main').text() +
        $('.content-in').text();
    let matchWords = [];
    for (let word of keywords) {
        if (mainText.includes(word)) {
            matchWords.push(word);
        }
    }
    if (matchWords.length > 0) {
        id = 4;
        tip += '包含违禁关键词：' + matchWords.join(' - ');
    }
    if (id === 0) {
        tip = '正常！';
    } else {
        $('#tipx').css('background-color', 'red');
        myAlert('⚠️ 警告提示', tip);
    }
    $('#tipx').text(`检查结果: ${tip}`);
    $(function () {
        // 创建复用的悬浮提示容器，避免每次鼠标移动时重复生成 DOM 节点。
        const $customTip = $('<div id="auto-tip"></div>');
        $('body').append($customTip);

        // 为匹配的元素统一绑定进入、移动和离开事件，并可通过条件函数筛选目标元素。
        function handleTip(selector, message, condition = () => true) {
            $(document)
                .on('mouseenter', selector, function (e) {
                    if (condition(this)) {
                        $customTip
                            .text(message)
                            .show()
                            .css({
                                left: e.clientX + 15 + 'px',
                                top: e.clientY + 15 + 'px',
                                opacity: 1,
                            });
                    }
                })
                .on('mousemove', selector, function (e) {
                    $customTip.css({
                        left: e.clientX + 15 + 'px',
                        top: e.clientY + 15 + 'px',
                    });
                })
                .on('mouseleave', selector, function () {
                    $customTip.css({ opacity: 0 }).hide();
                });
        }

        // 悬停在正文链接上时，提示页面中存在可点击链接。
        handleTip('.main a', '⚠️ 存在超链接！');

        // 悬停在非链接但使用手形指针的元素上时，提示该元素可能具有点击行为。
        handleTip('.main *[style*=pointer]', '👉 存在非超链接小手！', (el) => !$(el).is('a'));

        // 悬停在来源不属于本站图片域名的图片上时，提示存在外链图片。
        handleTip('.main img', '🖼️ 存在外链图片！', (el) => {
            const src = $(el).attr('src') || '';
            return !src.includes('.dlssyht.cn/');
        });
    });
}

// 添加css样式
const css = `
    <style>
        .description a,
        .main .content a,
        .description *[style*="pointer"],
        .main .content *[style*="pointer"],
        .description img:not([src*=".dlssyht.cn/"]),
        .main .content img:not([src*=".dlssyht.cn/"]) {
            color: white !important;
            padding-left: 5px !important;
            background-color: blue !important;
            border-left: 5px solid red !important;
        }

        .online-kefu {
            top: calc(50% + 150px) !important;
        }

        #shop-info {
            display: inline-block;
            position: absolute;
            font-size: 16px;
            height: 42px;
            line-height: 42px;
            right: 100px;
            color: white !important;
        }

        #shop-cat,
        #shop-cert {
            margin: 9px;
        }

        #shop-cert a {
            color: white !important;
        }

        #keywordx {
            color: red;
            display: inline-block;
            margin-top: 10px;
        }

        #divx {
            position: fixed;
            padding: 10px;
        }

        #tipx {
            position: absolute;
            color: white;
            height: 51px;
            line-height: 51px;
            background-color: green;
            font-size: 20px;
            width: 700px;
            text-align: center;
            border-radius: 0 4px 0 0;
            display: inline-block;
            margin: 0;
        }

        /* 下面为自定义弹窗样式 */
        .custom-alert-overlay {
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0, 0, 0, 0.2);
            backdrop-filter: blur(5px);
            /* 磨砂玻璃效果 */
            -webkit-backdrop-filter: blur(5px);
            display: flex;
            justify-content: center;
            align-items: center;
            z-index: 9999;
            opacity: 0;
            visibility: hidden;
            transition: all 0.3s ease;
        }

        .custom-alert-card {
            background: rgba(255, 255, 255, 0.95);
            width: 500px;
            padding: 24px;
            border-radius: 20px;
            box-shadow: 0 15px 35px rgba(0, 0, 0, 0.1);
            transform: scale(0.8) translateY(20px);
            transition: all 0.3s cubic-bezier(0.34, 1.56, 0.64, 1);
            /* 弹性入场动画 */
            text-align: center;
        }

        /* 显示状态 */
        .custom-alert-overlay.active {
            opacity: 1;
            visibility: visible;
        }

        .custom-alert-overlay.active .custom-alert-card {
            transform: scale(1) translateY(0);
        }

        .custom-alert-title {
            font-size: 18px;
            font-weight: 600;
            color: #1d1d1f;
            margin-bottom: 8px;
        }

        .custom-alert-message {
            font-size: 14px;
            color: #666;
            margin-bottom: 24px;
            line-height: 1.6;
        }

        .custom-alert-btn {
            background: #007AFF;
            color: white;
            border: none;
            width: 100%;
            padding: 12px;
            border-radius: 12px;
            font-size: 15px;
            font-weight: 500;
            cursor: pointer;
            transition: background 0.2s;
        }

        .custom-alert-btn:hover {
            background: #0063cc;
        }

        .custom-alert-btn:active {
            transform: scale(0.98);
        }

        #auto-tip {
            position: fixed;
            display: none;
            z-index: 9999;
            pointer-events: none;
            font-size: 20px;
            color: #ffffff;
            font-weight: 500;
            white-space: nowrap;
            padding: 5px 10px;
            background: linear-gradient(to right, #1d4ed8, #2563eb, #3b82f6);
            border-radius: 4px;
            box-shadow: 0 4px 15px rgba(0, 0, 0, 0.3);
            transition: opacity 0.2s;
            opacity: 0;
        }
    </style>
    `;
$("body").append(css);

// 按当前站点主机名配置需要展示的产品属性，以及每类属性对应的表单控件类型。
const displayPropertiesByHostname = {
    'testpage.qipeiyigou.com': [
        { keyword: '产品性质', type: 'checkbox' },
        { keyword: '专属车型', type: 'radio' },
    ],
    'cbm.qipeiyigou.com': [{ keyword: '服务专区', type: 'radio' }],
};

// 按下 Escape 键时，根据当前页面类型打开产品详情页或关闭详情窗口。
onKeyUp("Escape", function () {
    openCloseShopProducts();
});

if (url.includes("mshop/?")) {
    // 店铺首页：插入店铺类别和认证资料区域，并定时对齐到页面顶部导航栏。
    let html = `
        <div id="shop-info">
            <span id="shop-cat">商铺类别</span>
            <span id="shop-cert">
                <a target="_blank">认证资料</a>
            </span>
        </div>
        `;
    $("body").append(html);
    setInterval(() => {
        let top = $("#siteHeaderMenu").offset().top + "px";
        $("#shop-info").css("top", top);
    }, 1000);
    let shopId = window.__NUXT__.data["/api/siteData?undefined"]["dev"]["rawdata"]["basic_info"]["shop_info"]["id"];
    sendRequest(`http://admin.qipeiyigou.com/shops/shops_add.php?shops_id=${shopId}`, "", "GET", function (response) {
        let bigId = response.responseText.match(/big_id.*?>/)[0].match(/(\d+)/)[0];
        let subId = response.responseText.match(/sub_id".*>/)[0].match(/(\d+)/)[0];
        let certifiedInfo = "无";
        if (response.responseText.includes("certified_info")) {
            certifiedInfo = response.responseText.match(/https:\/\/aimg\d+\.dlssyht\.cn\/certified_info.*target/)[0].split("?")[0];
        }
        if (certifiedInfo === "无") {
            $("#shop-cert a").text("无认证资料");
        } else {
            $("#shop-cert a").attr("href", certifiedInfo);
        }
        sendRequest(`${location.origin}/dom/shops/ajax_get_class.php?big_id=${bigId}&sub_id=${subId}`, document.cookie, "GET", function (response) {
            $("#shop-cat").attr("title", "查询完毕……");
            let big_shop_class = response.responseText.split("selected")[1].split("<")[0].replace(">|-", "");
            let sub_shop_class = response.responseText.split("selected")[2].split("<")[0].replace(">", "");
            $("#shop-cat").attr("title", `${big_shop_class}-${sub_shop_class}`);
        });
    });
}
else if (url.includes("mshop/product/item")) {
    // 店铺产品详情页：展示关键词、检查结果、系统分类和站点配置的产品属性。
    let html = `
        <div id="divx">
            <span id="span1">查询中……</span><br>
            <span id="span2">系统分类：</span><br>
            <span id="span3"></span>
        </div>
        <p id="tipx">正在检查中……</p>
        `;
    $("body").append(html);
    setInterval(() => {
        let top = $(".content-wrap").offset().top + "px";
        let left = (($("body").width() - 1200) / 2 + 1223) + "px";
        $("#divx").css("top", top);
        $("#divx").css("left", left);
        top = $(".main").offset().top + 1 + "px";
        left = $(".main").offset().left + 249 + "px";
        $("#tipx").css("top", top);
        $("#tipx").css("left", left);
    }, 1000);
    $(".title h3").append(`<br><p id="keywordx"></p>`);
    $(".nav-link").click(() => {
        $("#divx, #tipx").remove();
    });
    showKeyword();
    checkProduct();
    let author = "-" + $(`meta[name="author"]`).attr("content");
    let proname = $("title").text().split(author)[0];
    let proId = url.split("/item/")[1].split("?")[0];
    let channelId = window.__NUXT__.data[`/api/product/item/${proId}?undefined`]["data"]["channelId"];
    let channelNameMap = await fetchChIdsAndTitles(`${location.origin}/dom/shops/shop_pro_manage.php`);
    let channelName = channelNameMap[channelId];
    let req_url = `${location.origin}/dom/sc_product.php?ch_id=${channelId}&id=${proId}`;
    sendRequest(req_url, document.cookie, "GET", function (response) {
        let productName = "";
        let regex = /<input[^>]+name="proname"[^>]+value="([^"]+)"/;
        let match = response.responseText.match(regex);
        if (match && match[1]) {
            productName = match[1];
            console.log("提取的产品名称: " + productName);
        } else {
            console.log("未找到产品名称");
        }
        if (proname === productName) {
            const configuredProperties = extractConfiguredProperties(response.responseText);
            $("#span3").html(configuredProperties.map((property) => `${property.replace(/\*[:：]/g, "")}<br>`).join(""));
            // 从响应文本中定位指定属性名，并读取其后紧邻的引号包裹值；缺少数据时返回 null。
            const getAttrId = (name) => {
                let part = response.responseText.split(`"${name}"`)[2];
                return part ? part.split(`"`)[1] : null;
            };

            let bigId = getAttrId("big_id");
            let subId = getAttrId("sub_id");
            let ssId = getAttrId("sub_sub_id");

            // 请求分类接口，取得一级、二级和三级分类编号对应的分类名称。
            let req_url = `http://admin.qipeiyigou.com/Ajax/VT/AjaxGetInfo.php?ch_id=${channelId}&req_method=5&one_cid=${bigId || ''}&two_cid=${subId || ''}`;

            sendRequest(req_url, "", "GET", function (res) {
                let resText = res.responseText;

                // 根据分类编号查找响应中的分类名称；编号或匹配内容不存在时返回 null。
                const getName = (id) => {
                    if (!id) return null;
                    let anchor = `"${id}","classname":`;
                    if (!resText.includes(anchor)) return null;
                    try {
                        return resText.split(anchor)[1].split(",")[0].replace(/"/g, '');
                    } catch (e) { return null; }
                };

                // 分别解析三级分类名称，允许接口未返回某一级分类。
                let c1 = getName(bigId);
                let c2 = getName(subId);
                let c3 = getName(ssId);

                // 忽略未解析出的名称，并按栏目、一级、二级、三级的顺序组合完整分类路径。
                let classChain = [channelName, c1, c2, c3].filter(Boolean).join('-');

                $("#span2").text(`系统分类：${classChain}`);
                $("#span1").text("查询完毕……");
            });

        }
    });
}
// End-682-22017-2026.12.17.150945
