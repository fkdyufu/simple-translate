(function(){"use strict";function de(n){return n}const E=globalThis.browser?.runtime?.id?globalThis.browser:globalThis.chrome;function yt(n,t){const e=n.trim();if(!e)return!1;if(e.startsWith("/")){const a=e.lastIndexOf("/");if(a>0){const o=e.slice(1,a),l=e.slice(a+1)||"i";try{return new RegExp(o,l).test(t.href)}catch{return!1}}}const s=e.toLowerCase(),i=t.hostname.toLowerCase();if(!s.includes("/")&&!s.includes("://")){if(s.startsWith("*.")){const a=s.slice(2);return i===a||i.endsWith(`.${a}`)}return s.includes("*")?tt(s).test(i):i===s||i.endsWith(`.${s}`)}const r=s.includes("://")?t.href.toLowerCase():`${i}${t.pathname}${t.search}`.toLowerCase();return tt(s).test(r)}function tt(n){const t=n.replace(/[.+^${}()|[\]\\]/g,"\\$&").replace(/\*/g,".*");return new RegExp(`^${t}$`,"i")}const Et={id:"github",name:"GitHub",description:"\u4EC5\u7FFB\u8BD1\u4ED3\u5E93 About \u7B80\u4ECB\u3001README\u3001Issue\u3001PR\u3001Discussion \u6B63\u6587\u4E0E\u6807\u9898\uFF0C\u4FDD\u62A4\u4EE3\u7801\u6811\u4E0E\u5BFC\u822A UI",matchHint:"github.com",matches:n=>n.hostname==="github.com",rule:{selectors:['[class*="sidebarSection__"] p[class*="description__"]',".BorderGrid-cell p.f4",".f4.my-3",".pinned-item-desc",'[itemprop="description"]',".markdown-body",".comment-body",".js-issue-title",".markdown-title",'[data-testid="issue-title"]','[data-testid="issue-body"]',".discussion-title",".release-header h1"],excludeSelectors:["pre",".highlight",".blob-code",".blob-wrapper",".author",".Label",".commit-tease",".js-navigation-item",".file-header","a.user-mention","a.issue-link"],splitBr:!1,insertMode:"append",extraCss:`
      .js-issue-title .tp-trans,
      [data-testid="issue-title"] .tp-trans {
        font-size: 0.72em;
        font-weight: 400;
        margin-top: 6px;
      }
      .markdown-body .tp-trans {
        margin-top: 0.35em;
      }
      [class*="sidebarSection__"] p[class*="description__"] .tp-trans,
      .BorderGrid-cell p.f4 .tp-trans {
        margin-top: 6px;
        font-size: 0.94em;
        line-height: 1.55;
      }
    `,contextHint:"GitHub \u5F00\u6E90\u9879\u76EE\u6587\u6863\u3001Issue \u4E0E\u4EE3\u7801\u8BA8\u8BBA\uFF0C\u4E25\u683C\u4FDD\u7559\u4EE3\u7801\u6807\u8BC6\u7B26\u3001CLI \u547D\u4EE4\u3001\u8DEF\u5F84\u4E0E API \u540D\u79F0\u3002"}},$=new Set(["SCRIPT","STYLE","NOSCRIPT","TEMPLATE","SVG","MATH","CANVAS","VIDEO","AUDIO","IFRAME","OBJECT","EMBED","PRE","TEXTAREA","INPUT","SELECT","OPTION","HEAD","META","LINK","TITLE"]),et=new Set(["CODE","KBD","SAMP","VAR"]),bt=["[data-tp-injected]","[data-tp-injected-ui]",'[translate="no"]',".notranslate",'[contenteditable="true"]','[aria-hidden="true"]',".katex",".MathJax",".mjx-container","pre"].join(",");function y(n){if(n.nodeType!==Node.ELEMENT_NODE)return!1;const t=n;return!!($.has(t.tagName)||t.hasAttribute("data-tp-injected")||t.hasAttribute("data-tp-injected-ui")||t.getAttribute("translate")==="no"||t.classList?.contains("notranslate")||t.classList?.contains("katex")||t.classList?.contains("MathJax")||t.getAttribute("aria-hidden")==="true")}function nt(n,t){const e=V(n);return st(j(Array.from(n.childNodes),t,e))}function Ct(n,t){const e=n[0]?.parentElement??null,s=e?V(e):!1;return st(j(n,t,s))}function j(n,t,e){let s="";for(const i of n){if(i.nodeType===Node.TEXT_NODE){const o=i.nodeValue??"";s+=e?o.replace(/\r\n?/g,`
`):o.replace(/[\r\n]+/g," ");continue}if(i.nodeType!==Node.ELEMENT_NODE)continue;const r=i;if(y(r))continue;if(r.tagName==="BR"){s+=`
`;continue}if(t.preserveInlineCode&&et.has(r.tagName)){const o=(r.textContent??"").trim().replace(/\s+/g," ");if(o){const l=o.startsWith("`")&&o.endsWith("`")?o:`\`${o}\``;s+=` ${l} `}continue}const a=e||V(r);s+=j(Array.from(r.childNodes),t,a)}return s}function V(n){const t=typeof n.className=="string"?n.className:"";if(/pre-wrap|pre-line|break-spaces|whitespace-pre/i.test(t))return!0;if(n instanceof HTMLElement){const e=n.style?.whiteSpace;if(e==="pre"||e==="pre-wrap"||e==="pre-line"||e==="break-spaces")return!0}try{const e=n.ownerDocument?.defaultView;if(e){const s=e.getComputedStyle(n).whiteSpace;if(s==="pre"||s==="pre-wrap"||s==="pre-line"||s==="break-spaces")return!0}}catch{}return!1}function st(n){return n.replace(/\r\n?/g,`
`).replace(/[ \t\f\v\u00A0]+/g," ").replace(/ *\n */g,`
`).replace(/\n{3,}/g,`

`).trim()}function vt(n){return n.replace(/[\u00A0\s]+/g," ").trim()}const xt=/^(https?:\/\/|www\.)\S+$/i,Tt=/^[^\s@]+@[^\s@]+\.[^\s@]+$/,At=/^[@#][\w.-]+$/,St=/^[+\-$€£¥%#vV]?\d[\d.,:\-/年月日时分秒%kKmMbBgGtT]*$/;function D(n,t){const e=n.trim();if(e.length<2)return!1;const s=e.replace(/`[^`]+`/g,"").trim();if(s.length<2||xt.test(s)||Tt.test(s)||At.test(s)||St.test(s))return!1;const i=s.match(/[\p{L}]/gu);return!(!i||i.length<2||t.skipTargetLang&&it(s,t.targetLang))}function it(n,t){const e=t.trim().toLowerCase(),s=n.match(/[\p{L}]/gu);if(!s||s.length===0)return!1;if(e.includes("\u4E2D\u6587")||e.includes("\u6C49\u8BED")||e.includes("chinese")||e==="zh"||e.startsWith("zh-")){const i=n.match(/[\u4E00-\u9FFF\u3400-\u4DBF]/g)?.length??0,r=n.match(/[\u3040-\u30FF]/g)?.length??0;if(r>=2&&r/Math.max(1,i+r)>.12)return!1;const a=n.match(/[A-Za-z]/g)?.length??0,o=i/s.length;return i>=2&&(o>=.4||i>=6&&i*2.5>=a)}if(e.includes("\u65E5")||e.includes("japanese")||e==="ja"){const i=n.match(/[\u3040-\u30FF]/g)?.length??0;return i>=2&&i/s.length>=.25}if(e.includes("\u97E9")||e.includes("\u97D3")||e.includes("korean")||e==="ko"){const i=n.match(/[\uAC00-\uD7AF]/g)?.length??0;return i>=2&&i/s.length>=.4}return e.includes("\u82F1")||e.includes("english")||e==="en"?(n.match(/[A-Za-z]/g)?.length??0)/s.length>=.9:!1}const x=new Set(["ADDRESS","ARTICLE","ASIDE","BLOCKQUOTE","CAPTION","DD","DETAILS","DIALOG","DIV","DL","DT","FIELDSET","FIGCAPTION","FIGURE","FOOTER","FORM","H1","H2","H3","H4","H5","H6","HEADER","HGROUP","HR","LI","MAIN","NAV","OL","P","PRE","SECTION","SUMMARY","TABLE","TBODY","TD","TFOOT","TH","THEAD","TR","UL"]),q=new Set(["P","H1","H2","H3","H4","H5","H6","LI","BLOCKQUOTE","FIGCAPTION","DT","DD","TD","TH","SUMMARY","CAPTION"]),rt=new Set(["NAV","FOOTER","BUTTON"]),at=new Set(["SPAN","A","STRONG","EM","B","I","LABEL","Q","CITE"]),It=/\b(?:username|user\s+name|nick\s*name|uploader|byline\s+author|channel\s+name|video\s+detail\s+block|action\s+buttons?|more\s+action\s+menu|reply\s+block|comment\s+actions?|comment\s+btn|button\s+class|general\s+btn|thumbs\s+(?:up|down)|vote\s+total|kebab\s+menu|share\s+btn|pagination|breadcrumbs?)\b/,Dt=/\b(?:bio|biography|note|notes|comment|post|article|summary|description|quote)\b/;function ot(n,t){const e=[],{rule:s}=t;if(s.selectors.length>0){const i=Nt(n,s.selectors);for(const r of i)B(r,s.excludeSelectors)||Lt(r,t,e);return e}if(n instanceof HTMLElement&&n.tagName!=="BODY"&&n.tagName!=="HTML"&&!v(n)){const i=kt(n);if(i&&Y(i)&&!y(i)&&!B(i,s.excludeSelectors)&&!Ft(i))return t.rule.splitBr&&M(i)?C(i,t,e):L(i,t,e),e}return N(n,t,e),e}function Nt(n,t){const e=[],s=new Set;for(const i of t){const r=i.trim();if(r)try{if(n instanceof HTMLElement){n.matches(r)&&!s.has(n)&&(s.add(n),e.push(n));const o=n.closest(r);o&&!s.has(o)&&(s.add(o),e.push(o))}const a=n.querySelectorAll(r);for(const o of a)s.has(o)||(s.add(o),e.push(o))}catch{}}return e}function Lt(n,t,e){if(!(!Y(n)||y(n))&&!Pt(n,t.scannedElements)){if(t.rule.splitBr&&M(n)){C(n,t,e);return}if(v(n)){if(w(n)){C(n,t,e);return}N(n,t,e,!0);return}L(n,t,e)}}function N(n,t,e,s=!1){const i=Array.from(n.children);for(const r of i)if(r instanceof HTMLElement&&!(!Y(r)||y(r))&&!B(r,t.rule.excludeSelectors)&&!(!s&&rt.has(r.tagName))&&!(!s&&z(r))&&!et.has(r.tagName)){if(t.rule.splitBr&&M(r)){C(r,t,e,s);continue}if(v(r)){w(r)?C(r,t,e,s):N(r,t,e,s);continue}(q.has(r.tagName)||x.has(r.tagName)||T(r.tagName)||at.has(r.tagName))&&L(r,t,e)}}function C(n,t,e,s=!0){if(t.scannedElements.has(n))return;if(n.querySelector(":scope > [data-tp-injected]")){t.scannedElements.add(n);return}t.scannedElements.add(n);let i=[];const r=()=>{if(i.length===0)return;const a=Ct(i,{preserveInlineCode:t.preserveInlineCode});if(D(a,{targetLang:t.targetLang,skipTargetLang:t.skipTargetLang})){const o=Bt(i);e.push({id:t.nextId(),element:n,sourceText:a,insertMode:"append",mountAfterNode:o})}i=[]};for(const a of Array.from(n.childNodes)){if(a.nodeType===Node.ELEMENT_NODE){const o=a;if(y(o))continue;if(o.tagName==="BR"){r();continue}if(x.has(o.tagName)){r(),!B(o,t.rule.excludeSelectors)&&(s||!z(o))&&(t.rule.splitBr&&M(o)?C(o,t,e,s):v(o)?N(o,t,e,s):L(o,t,e));continue}}i.push(a)}r()}function L(n,t,e){const s=!!n.querySelector(":scope > [data-tp-injected]")||!!(n.hasAttribute("data-tp-source-after")&&n.nextElementSibling?.hasAttribute("data-tp-injected"));if(t.scannedElements.has(n)||s){if(!t.scannedTexts){t.scannedElements.add(n);return}const a=t.scannedTexts.get(n),o=nt(n,{preserveInlineCode:t.preserveInlineCode});if(a===void 0||a===o){t.scannedElements.add(n);return}Mt(n),t.scannedElements.delete(n),t.scannedTexts.delete(n)}const i=nt(n,{preserveInlineCode:t.preserveInlineCode});if(!D(i,{targetLang:t.targetLang,skipTargetLang:t.skipTargetLang}))return;t.scannedElements.add(n),t.scannedTexts?.set(n,i);const r=wt(n,t.rule.insertMode);e.push({id:t.nextId(),element:n,sourceText:i,insertMode:t.rule.insertMode,link:r})}function Mt(n){n.querySelectorAll(":scope > [data-tp-injected]").forEach(t=>t.remove()),n.hasAttribute("data-tp-source-after")&&n.nextElementSibling?.hasAttribute("data-tp-injected")&&n.nextElementSibling.remove(),n.removeAttribute("data-tp-ready"),n.removeAttribute("data-tp-host"),n.removeAttribute("data-tp-source-after")}function W(n){const t=n.getAttribute("href")?.trim()??"";if(t&&!/^(javascript|data|vbscript):/i.test(t))return{href:n.href||t,target:n.getAttribute("target")||void 0,rel:n.getAttribute("rel")||void 0}}function wt(n,t){if(n.tagName==="A")return t==="after"?W(n):void 0;const e=n.querySelectorAll(":scope > a[href]");if(e.length===1&&n.children.length===1){const s=e[0];if(s){const i=(n.textContent??"").trim().length,r=(s.textContent??"").trim().length;if(i>0&&r/i>=.85)return W(s)}}}function Bt(n){for(let t=n.length-1;t>=0;t--){const e=n[t];if(e&&!(e.nodeType===Node.TEXT_NODE&&!(e.nodeValue??"").trim()))return e}return n[n.length-1]}function T(n){return n.includes("-")}function kt(n){let t=n;for(;t&&t.tagName!=="BODY"&&t.tagName!=="HTML";){if(q.has(t.tagName)||x.has(t.tagName)||T(t.tagName))return v(t)?null:t;if(at.has(t.tagName)&&t.parentElement&&v(t.parentElement)&&!w(t.parentElement))return t;t=t.parentElement}return null}function z(n){if((n.getAttribute("rel")??"").trim().toLowerCase()==="author"||(n.getAttribute("itemprop")??"").trim().toLowerCase()==="author")return!0;const s=(n.getAttribute("role")??"").trim().toLowerCase();if(s==="button"||s==="menu"||s==="menubar"||s==="toolbar"||s==="tablist")return!0;const i=typeof n.className=="string"?n.className:"",r=n.id||"";if(!i&&!r)return!1;const a=`${i} ${r}`.replace(/([a-z0-9])([A-Z])/g,"$1 $2").replace(/[-_]+/g," ").toLowerCase();return!!(It.test(a)||/\bauthor\b/.test(a)&&!Dt.test(a)&&(n.textContent??"").trim().length<=50)}function Ft(n){let t=n;for(;t&&t.tagName!=="BODY"&&t.tagName!=="HTML";){if(rt.has(t.tagName)||z(t))return!0;t=t.parentElement}return!1}function Pt(n,t){let e=n.parentElement;for(;e;){if(t.has(e))return!0;e=e.parentElement}return!1}function v(n){const t=Array.from(n.children);let e=0,s=0;for(const a of t)!y(a)&&T(a.tagName)&&s++;const i=q.has(n.tagName),r=w(n);if(!i&&!r&&s>=2)return!0;for(;t.length>0&&e<160;){const a=t.pop();if(!y(a)){if(e++,x.has(a.tagName))return!0;if(!i&&!r&&T(a.tagName)){for(const o of Array.from(a.children))if(!y(o)&&T(o.tagName))return!0}for(const o of Array.from(a.children))t.push(o)}}return!1}function M(n){let t=!1,e=!1,s=!1;for(const i of Array.from(n.childNodes))if(i.nodeType===Node.TEXT_NODE&&(i.nodeValue??"").trim().length>=2)s=!0;else if(i.nodeType===Node.ELEMENT_NODE){const r=i;r.tagName==="BR"?t=!0:x.has(r.tagName)?e=!0:!y(r)&&(r.textContent??"").trim().length>=2&&(s=!0)}return t&&s||e&&s}function w(n){let t=0;for(const e of Array.from(n.childNodes))if(e.nodeType===Node.TEXT_NODE&&(t+=(e.nodeValue??"").trim().length,t>=4))return!0;return!1}function B(n,t){if($.has(n.tagName)||n.closest(bt))return!0;for(const e of t){const s=e.trim();if(s)try{if(n.matches(s)||n.closest(s))return!0}catch{}}return!1}function Y(n){return!(n.hidden||n.closest("[hidden]")||n.style?.display==="none"||n.style?.visibility==="hidden")}const Ot=[{id:"youtube",name:"YouTube",description:"\u7CBE\u51C6\u7FFB\u8BD1\u89C6\u9891\u6807\u9898\u3001\u7B80\u4ECB\u3001\u8BC4\u8BBA\u533A\u4E0E\u56DE\u590D\uFF0C\u4FDD\u62A4\u64AD\u653E\u5668\u63A7\u4EF6\u5E76\u89E3\u9664\u8BC4\u8BBA\u884C\u6570\u622A\u65AD",matchHint:"*.youtube.com",matches:n=>n.hostname==="youtube.com"||n.hostname.endsWith(".youtube.com"),rule:{selectors:["ytd-watch-metadata #title h1 yt-formatted-string","ytd-video-primary-info-renderer h1.title yt-formatted-string","ytd-text-inline-expander #attributed-snippet-text","ytd-text-inline-expander #expanded yt-attributed-string","ytd-text-inline-expander #plain-snippet-text","ytd-expander #description yt-formatted-string","ytd-comment-view-model #content-text","ytd-comment-renderer #content-text","ytd-backstage-post-renderer #content-text","#video-title","yt-lockup-metadata-view-model h3 a",".metadata-snippet-text",".metadata-snippet-text-navigation"],excludeSelectors:["#movie_player",".html5-video-player","ytd-masthead","tp-yt-app-drawer","ytd-mini-guide-renderer","ytd-comment-simplebox-renderer","#author-text","ytd-author-comment-badge-renderer","#published-time-text","ytd-comment-action-buttons-renderer","ytd-menu-renderer","pre","code"],splitBr:!1,insertMode:"append",extraCss:`
      ytd-expander #content:has([data-tp-injected]),
      ytd-comment-view-model #content-text[data-tp-host],
      ytd-comment-renderer #content-text[data-tp-host],
      ytd-backstage-post-renderer #content-text[data-tp-host],
      ytd-text-inline-expander:has([data-tp-injected]),
      #attributed-snippet-text[data-tp-host],
      #plain-snippet-text[data-tp-host],
      ytd-watch-metadata #title h1:has([data-tp-injected]),
      ytd-watch-metadata #title h1 yt-formatted-string[data-tp-host],
      #video-title[data-tp-host],
      a#video-title-link:has([data-tp-injected]),
      yt-lockup-metadata-view-model h3:has([data-tp-injected]),
      yt-lockup-metadata-view-model h3 a[data-tp-host] {
        display: block !important;
        max-height: none !important;
        overflow: visible !important;
        -webkit-line-clamp: unset !important;
      }

      ytd-watch-metadata #title h1 yt-formatted-string .tp-trans {
        font-size: 0.78em;
        font-weight: 500;
        line-height: 1.45;
        margin-top: 4px;
      }

      #video-title .tp-trans,
      yt-lockup-metadata-view-model h3 a .tp-trans {
        font-size: 0.9em;
        font-weight: 400;
        line-height: 1.4;
        margin-top: 3px;
      }

      #content-text .tp-trans {
        margin-top: 5px;
        line-height: 1.6;
      }
    `,contextHint:"YouTube \u89C6\u9891\u6807\u9898\u3001\u7B80\u4ECB\u4E0E\u8BC4\u8BBA\u533A\u4E92\u52A8\u8BA8\u8BBA\uFF0C\u8BD1\u6587\u4FDD\u6301\u81EA\u7136\u53E3\u8BED\u5316\uFF0C\u4FDD\u7559\u5E38\u89C1\u7F51\u7EDC\u7528\u8BED\u3001\u4EBA\u540D\u3001\u9891\u9053\u540D\u4E0E\u65F6\u95F4\u8F74\u5F15\u7528\u3002"}},{id:"hacker-news",name:"Hacker News",description:"\u7CBE\u51C6\u4F18\u5316\u5E16\u5B50\u6807\u9898\u6392\u7248\u3001\u8BC4\u8BBA\u533A <br>/\u6DF7\u6392\u6BB5\u843D\u4E0E\u4EE3\u7801\u5757\u4FDD\u62A4",matchHint:"news.ycombinator.com",matches:n=>n.hostname==="news.ycombinator.com",rule:{selectors:[".titleline > a",".commtext",".toptext"],excludeSelectors:[".sitebit",".reply",".subtext","pre","code"],splitBr:!0,insertMode:"append",extraCss:`
      .titleline { display: inline; }
      .tp-hn-title-trans {
        display: block !important;
        margin-top: 3px !important;
        margin-bottom: 2px !important;
        font-size: 13px !important;
        line-height: 1.45 !important;
      }
      .commtext .tp-trans {
        margin-top: 4px;
        margin-bottom: 6px;
      }
    `,contextHint:"Hacker News \u79D1\u6280\u3001\u7F16\u7A0B\u4E0E\u521B\u4E1A\u793E\u533A\u8BA8\u8BBA\uFF0C\u8BF7\u4FDD\u7559\u6280\u672F\u672F\u8BED\u3001\u4EA7\u54C1\u540D\u4E0E\u5E38\u89C1\u82F1\u6587\u7F29\u5199\u3002"},extractUnits(n,t,e){const s=`hn-${Date.now()}`;let i=0;return ot(n,{rule:e,targetLang:"\u7B80\u4F53\u4E2D\u6587",preserveInlineCode:!0,skipTargetLang:!1,nextId:()=>`${s}-${++i}`,scannedElements:new WeakSet}).filter(o=>!(o.element.matches(".titleline > a")&&o.element.closest(".titleline")?.nextElementSibling?.hasAttribute("data-tp-injected"))).map(o=>{if(o.element.matches(".titleline > a")){const l=o.element,h=o.element.closest(".titleline");return{...o,element:h??o.element,insertMode:"after",link:W(l),customMount:(p,m)=>{m.classList.add("tp-hn-title-trans");const g=p.element;g.parentNode?g.parentNode.insertBefore(m,g.nextSibling):t.body.appendChild(m)}}}return o})}},Et,{id:"reddit",name:"Reddit",description:"\u7CBE\u51C6\u63D0\u53D6\u5E16\u5B50\u4E0E\u8BC4\u8BBA\u533A\u5185\u5BB9\uFF0C\u5E76\u89E3\u9664\u6807\u9898\u884C\u6570\u622A\u65AD\u9650\u5236",matchHint:"*.reddit.com",matches:n=>n.hostname==="reddit.com"||n.hostname.endsWith(".reddit.com"),rule:{selectors:['h1[slot="title"]','a[slot="title"]','[slot="text-body"]','[slot="comment"]',".title a.title",".usertext-body .md"],excludeSelectors:["shreddit-comment-action-row",".tagline",".flat-list",".domain","pre","code"],splitBr:!1,insertMode:"append",extraCss:`
      a[slot="title"],
      h1[slot="title"] {
        display: block !important;
        overflow: visible !important;
        max-height: none !important;
        -webkit-line-clamp: unset !important;
      }
      [slot="comment"] .tp-trans {
        margin-top: 0.3em;
      }
    `,contextHint:"Reddit \u793E\u533A\u8BA8\u8BBA\u5E16\u5B50\u4E0E\u8BC4\u8BBA\uFF0C\u8BD1\u6587\u4FDD\u6301\u81EA\u7136\u6D41\u7545\u7684\u793E\u533A\u53E3\u8BED\u98CE\u683C\uFF0C\u4FDD\u7559\u4E13\u6709\u540D\u8BCD\u4E0E\u6897\u7684\u8BED\u5883\u3002"}}];function Rt(n,t,e){const s=new Set(e.disabledAdapterIds),i=Ot.find(f=>!s.has(f.id)&&_t(f,n,t)),r=e.siteRules.find(f=>f.enabled&&yt(f.match,n)),a=n.hostname.toLowerCase(),o=e.autoTranslateDomains.some(f=>a===f||a.endsWith(`.${f}`)),l=i?.rule,h=r?.selectors&&r.selectors.length>0?k(r.selectors):k(l?.selectors??[]),p=Array.from(new Set([...k(l?.excludeSelectors??[]),...k(r?.excludeSelectors??[])])),m=[l?.extraCss?.trim()??"",r?.extraCss?.trim()??""].filter(Boolean),g=i?.getContextHint?.(t)??l?.contextHint,S=r?.contextHint?.trim()||g?.trim()||void 0,u=r?.displayMode&&r.displayMode!=="inherit"?r.displayMode:l?.displayMode&&l.displayMode!=="inherit"?l.displayMode:void 0,c={adapterId:i?.id,adapterName:i?.name,ruleId:r?.id,ruleName:r?.name,autoTranslate:!!(r?.autoTranslate??l?.autoTranslate??o),selectors:h,excludeSelectors:p,splitBr:r?.splitBr??l?.splitBr??!1,insertMode:r?.insertMode??l?.insertMode??"append",displayMode:u,extraCss:m.join(`

`),contextHint:S};return o&&(c.autoTranslate=!0),{adapter:i,userRule:r,rule:c}}function _t(n,t,e){try{return n.matches(t,e)}catch{return!1}}function k(n){return n.map(t=>t.trim()).filter(Boolean)}class Ht{pending=[];timer=null;cleared=!1;windowMs;maxItems;maxChars;onBatch;constructor(t){this.windowMs=t.windowMs??80,this.maxItems=Math.max(1,t.maxItems),this.maxChars=Math.max(200,t.maxChars),this.onBatch=t.onBatch}updateLimits(t,e){this.maxItems=Math.max(1,t),this.maxChars=Math.max(200,e)}enqueue(t){if(this.cleared=!1,this.pending.push(t),this.pending.length>=this.maxItems){this.flush();return}this.timer||(this.timer=setTimeout(()=>this.flush(),this.windowMs))}flush(){if(this.timer&&(clearTimeout(this.timer),this.timer=null),this.pending.length===0)return;this.cleared=!1;const t=this.pending.splice(0,this.pending.length).sort(Ut);let e=[],s=0;for(const i of t){if(this.cleared)return;const r=i.sourceText.length;if(e.length>0&&(e.length>=this.maxItems||s+r>this.maxChars)){if(this.onBatch(e),this.cleared)return;e=[],s=0}e.push(i),s+=r}!this.cleared&&e.length>0&&this.onBatch(e)}clear(){this.cleared=!0,this.timer&&(clearTimeout(this.timer),this.timer=null),this.pending=[]}}function Ut(n,t){if(n.element===t.element)return 0;try{const e=n.element.compareDocumentPosition(t.element);if(e&Node.DOCUMENT_POSITION_FOLLOWING)return-1;if(e&Node.DOCUMENT_POSITION_PRECEDING)return 1}catch{}return 0}const lt="tp-capsule-host";class Gt{constructor(t,e){this.doc=t,this.callbacks=e}doc;callbacks;host=null;pill=null;labelEl=null;modeSwitchBtn=null;contextMenuEl=null;visible=!1;topPercent=62;state={active:!1,loading:!1,displayMode:"bilingual"};dragging=!1;dragMoved=!1;dragStartY=0;dragStartPercent=62;setTopPercent(t){this.topPercent=$t(t,8,92),this.host&&this.host.style.setProperty("top",`${this.topPercent}%`,"important")}setState(t){this.state=t,this.syncStateDom()}show(){this.ensureMounted(),this.visible=!0,this.host&&this.host.style.setProperty("display","block","important"),this.syncStateDom()}hide(){this.visible=!1,this.closeContextMenu(),this.host&&this.host.style.setProperty("display","none","important")}isVisible(){return this.visible}markStale(){this.ensureMounted(),this.visible=!0,this.host&&this.host.style.setProperty("display","block","important"),this.pill?.classList.remove("is-active","is-loading"),this.labelEl&&(this.labelEl.textContent="\u8BF7\u5237\u65B0"),this.pill?.setAttribute("title","\u63D2\u4EF6\u5DF2\u66F4\u65B0\uFF0C\u8BF7\u6309 F5 \u5237\u65B0\u5F53\u524D\u9875\u9762\u540E\u4F7F\u7528")}destroy(){this.host?.remove(),this.host=null,this.pill=null,this.labelEl=null,this.modeSwitchBtn=null,this.contextMenuEl=null,this.visible=!1}ensureMounted(){if(this.host&&this.host.isConnected)return;this.doc.getElementById(lt)?.remove();const e=this.doc.createElement("div");e.id=lt,e.setAttribute("data-tp-injected-ui","1"),e.setAttribute("translate","no"),e.className="notranslate",e.style.setProperty("position","fixed","important"),e.style.setProperty("right","0px","important"),e.style.setProperty("top",`${this.topPercent}%`,"important"),e.style.setProperty("transform","translateY(-50%)","important"),e.style.setProperty("z-index","2147483646","important"),e.style.setProperty("pointer-events","none","important"),e.style.setProperty("margin","0","important"),e.style.setProperty("padding","0","important"),e.style.setProperty("border","none","important"),e.style.setProperty("background","transparent","important"),e.style.setProperty("display","none","important");const s=e.attachShadow({mode:"open"}),i=this.doc.createElement("style");i.textContent=jt,s.appendChild(i);const r=this.doc.createElement("div");r.className="tp-cap-wrap";const a=this.doc.createElement("div");a.className="tp-cap-pill",a.setAttribute("role","button"),a.setAttribute("tabindex","0"),a.setAttribute("title",`\u5DE6\u952E\uFF1A\u7FFB\u8BD1 / \u539F\u6587 (Alt+A)
\u53F3\u952E\uFF1A\u5207\u6362\u300C\u53CC\u8BED / \u4EC5\u8BD1\u6587\u300D
\u6309\u4F4F\u4E0A\u4E0B\u62D6\u52A8\u53EF\u8C03\u6574\u9AD8\u5EA6`),a.setAttribute("aria-label","\u5207\u6362\u7F51\u9875\u7FFB\u8BD1");const o=this.doc.createElement("span");o.className="tp-cap-dot";const l=this.doc.createElement("span");l.className="tp-cap-label",l.textContent="\u8BD1";const h=this.doc.createElement("button");h.type="button",h.className="tp-cap-close",h.title="\u5728\u6B64\u7F51\u7AD9\u9690\u85CF\u60AC\u6D6E\u6807",h.setAttribute("aria-label","\u5728\u6B64\u7F51\u7AD9\u9690\u85CF\u60AC\u6D6E\u6807"),h.textContent="\xD7",a.append(o,l,h);const p=this.doc.createElement("div");p.className="tp-cap-menu",p.hidden=!0;const m=this.doc.createElement("button");m.type="button",m.className="tp-cap-menu-item",m.textContent="\u5207\u6362\u4E3A\uFF1A\u4EC5\u663E\u793A\u8BD1\u6587";const g=this.doc.createElement("button");g.type="button",g.className="tp-cap-menu-item",g.textContent="\u5728\u6B64\u7F51\u7AD9\u9690\u85CF\u60AC\u6D6E\u6807",p.append(m,g),r.append(p,a),s.appendChild(r),a.addEventListener("pointerdown",u=>{if(u.button===0&&!u.target?.closest(".tp-cap-close")){this.closeContextMenu(),this.dragging=!0,this.dragMoved=!1,this.dragStartY=u.clientY,this.dragStartPercent=this.topPercent;try{a.setPointerCapture(u.pointerId)}catch{}}}),a.addEventListener("pointermove",u=>{if(!this.dragging)return;const c=u.clientY-this.dragStartY;if(!this.dragMoved&&Math.abs(c)>4&&(this.dragMoved=!0,a.classList.add("is-dragging")),this.dragMoved){const f=Math.max(window.innerHeight||800,200),G=c/f*100;this.setTopPercent(this.dragStartPercent+G)}});const S=(u,c)=>{if(this.dragging){this.dragging=!1,a.classList.remove("is-dragging");try{a.hasPointerCapture?.(u.pointerId)&&a.releasePointerCapture(u.pointerId)}catch{}this.dragMoved?(this.dragMoved=!1,this.callbacks.onPositionChange(Math.round(this.topPercent*10)/10)):c&&this.callbacks.onToggle()}};a.addEventListener("pointerup",u=>S(u,!0)),a.addEventListener("pointercancel",u=>S(u,!1)),a.addEventListener("keydown",u=>{(u.key==="Enter"||u.key===" ")&&(u.preventDefault(),this.callbacks.onToggle())}),h.addEventListener("click",u=>{u.preventDefault(),u.stopPropagation(),this.closeContextMenu(),this.callbacks.onHideForSite()}),a.addEventListener("contextmenu",u=>{u.preventDefault(),u.stopPropagation(),p.hidden=!p.hidden}),m.addEventListener("click",u=>{u.preventDefault(),u.stopPropagation(),this.closeContextMenu(),this.callbacks.onToggleDisplayMode()}),g.addEventListener("click",u=>{u.preventDefault(),u.stopPropagation(),this.closeContextMenu(),this.callbacks.onHideForSite()}),this.doc.addEventListener("pointerdown",u=>{p.hidden||u.target!==e&&this.closeContextMenu()},{passive:!0}),(this.doc.body||this.doc.documentElement).appendChild(e),this.host=e,this.pill=a,this.labelEl=l,this.modeSwitchBtn=m,this.contextMenuEl=p,this.syncStateDom()}closeContextMenu(){this.contextMenuEl&&(this.contextMenuEl.hidden=!0)}syncStateDom(){!this.pill||!this.labelEl||(this.pill.classList.toggle("is-active",this.state.active),this.pill.classList.toggle("is-loading",this.state.loading),this.state.loading?this.labelEl.textContent="\u8BD1\u4E2D":this.state.active?this.labelEl.textContent="\u539F\u6587":this.labelEl.textContent="\u8BD1",this.modeSwitchBtn&&(this.modeSwitchBtn.textContent=this.state.displayMode==="translatedOnly"?"\u5207\u6362\u4E3A\uFF1A\u53CC\u8BED\u5BF9\u7167 (Alt+S)":"\u5207\u6362\u4E3A\uFF1A\u4EC5\u663E\u793A\u8BD1\u6587 (Alt+S)"))}}function $t(n,t,e){return Math.max(t,Math.min(e,n))}const jt=`
.tp-cap-wrap {
  position: relative;
  display: flex;
  align-items: center;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
  user-select: none;
  -webkit-user-select: none;
}

.tp-cap-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 8px 0 10px;
  border-radius: 999px 0 0 999px;
  background: rgba(15, 23, 42, 0.84);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.2);
  border-right: none;
  box-shadow: -2px 4px 12px rgba(15, 23, 42, 0.22);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  cursor: pointer;
  opacity: 0.82;
  transform: translateX(22px);
  transition: transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1),
              opacity 0.18s ease,
              background 0.18s ease;
  touch-action: none;
}

.tp-cap-pill.is-active {
  background: rgba(2, 132, 199, 0.92);
  border-color: rgba(186, 230, 253, 0.45);
  opacity: 0.95;
}

.tp-cap-pill:hover,
.tp-cap-pill:focus-visible,
.tp-cap-pill.is-dragging {
  opacity: 1;
  transform: translateX(0);
}

.tp-cap-pill.is-dragging {
  cursor: grabbing;
  transition: opacity 0.12s ease;
}

.tp-cap-dot {
  width: 6px;
  height: 6px;
  border-radius: 999px;
  background: #38bdf8;
  flex-shrink: 0;
  transition: background 0.18s ease, transform 0.18s ease;
}

.tp-cap-pill.is-active .tp-cap-dot {
  background: #ffffff;
}

.tp-cap-pill.is-loading .tp-cap-dot {
  background: #7dd3fc;
  animation: tp-cap-breathe 0.9s ease-in-out infinite;
}

@keyframes tp-cap-breathe {
  0%, 100% { opacity: 0.35; transform: scale(0.8); }
  50% { opacity: 1; transform: scale(1.35); }
}

.tp-cap-label {
  font-size: 12.5px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1;
  white-space: nowrap;
}

.tp-cap-close {
  all: unset;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  margin-left: 2px;
  border-radius: 999px;
  font-size: 13px;
  line-height: 1;
  opacity: 0.65;
  cursor: pointer;
  transition: opacity 0.14s ease, background 0.14s ease;
}

.tp-cap-close:hover {
  opacity: 1;
  background: rgba(255, 255, 255, 0.22);
}

.tp-cap-menu {
  pointer-events: auto;
  position: absolute;
  right: calc(100% + 6px);
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  background: rgba(15, 23, 42, 0.95);
  color: #f8fafc;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 8px;
  padding: 4px;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.25);
  white-space: nowrap;
}

.tp-cap-menu[hidden] {
  display: none !important;
}

.tp-cap-menu-item {
  all: unset;
  display: block;
  padding: 6px 10px;
  border-radius: 5px;
  font-size: 12px;
  cursor: pointer;
}

.tp-cap-menu-item:hover {
  background: rgba(56, 189, 248, 0.22);
}
`.trim(),Vt='nav, footer, [role="navigation"], #movie_player, ytd-masthead, tp-yt-app-drawer, ytd-mini-guide-renderer, pre, code, script, style, noscript, svg, math, [translate="no"], .notranslate, [data-tp-injected], [data-tp-injected-ui]',qt=new Set(["P","H1","H2","H3","H4","H5","H6","LI","TD","TH","DT","DD","BLOCKQUOTE","FIGCAPTION","SUMMARY","ARTICLE","SECTION","DIV","MAIN"]);function Wt(n,t){const e=n.body,s=Kt(n,t);if(!e)return{hasForeignContent:s,foreignBlocks:0,foreignChars:0,targetChars:0,ready:!1};const i=new Map,r=n.createTreeWalker(e,NodeFilter.SHOW_TEXT);let a,o=0;for(;(a=r.nextNode())!==null&&!(o>=350);){const u=(a.nodeValue??"").trim();if(!u)continue;const c=a.parentElement;if(!c||$.has(c.tagName)||y(c)||c.closest(Vt)||Yt(c))continue;const f=zt(c,e),G=i.get(f);if(G)G.push(u);else{if(i.size>=70)break;i.set(f,[u])}o++}let l=0,h=0,p=0;for(const u of i.values()){const c=vt(u.join(" "));if(!(c.length<8)&&D(c,{targetLang:t,skipTargetLang:!1})){if(it(c,t))p+=c.length;else{const f=c.split(/\s+/).filter(Boolean).length;c.length>=20&&(f>=3||c.length>=30)?(l++,h+=c.length):c.length>=12&&f>=2&&(h+=c.length)}if(h+p>=4500)break}}const m=h+p;if(m<20&&l===0)return{hasForeignContent:s,foreignBlocks:l,foreignChars:h,targetChars:p,ready:!1};const g=m>0?h/m:0;return{hasForeignContent:l>=2||h>=80||m>=20&&g>=.18||s&&p<80&&h>0,foreignBlocks:l,foreignChars:h,targetChars:p,ready:!0}}function zt(n,t){let e=n;for(;e&&e!==t;){if(qt.has(e.tagName)||e.tagName.includes("-"))return e;e=e.parentElement}return t}function Yt(n){let t=n,e=0;for(;t&&e<6;){if(t.hidden||t.getAttribute("aria-hidden")==="true"||t.style?.display==="none"||t.style?.visibility==="hidden")return!0;t=t.parentElement,e++}return!1}function Kt(n,t){const e=(n.documentElement.getAttribute("lang")??"").trim().toLowerCase();if(!e)return!1;const s=t.trim().toLowerCase();return s.includes("\u4E2D\u6587")||s.includes("chinese")||s.startsWith("zh")?!e.startsWith("zh"):s.includes("\u82F1")||s.includes("english")||s==="en"?!e.startsWith("en"):s.includes("\u65E5")||s.includes("japanese")||s==="ja"?!e.startsWith("ja"):s.includes("\u97E9")||s.includes("\u97D3")||s.includes("korean")||s==="ko"?!e.startsWith("ko"):!0}const Xt=/^[+\-$€£¥%#vV]?\d[\d.,:\-/\s%kKmMbBgGtT]*$/,Qt="[data-tp-injected], [data-tp-injected-ui], script, style, noscript, svg, video, audio, #movie_player";class Jt{constructor(t){this.callbacks=t}callbacks;intersection=null;mutation=null;elementUnits=new Map;pendingAdded=new Set;mutationTimer=null;start(t){if(this.stop(),typeof IntersectionObserver<"u"&&(this.intersection=new IntersectionObserver(e=>{const s=[];for(const i of e){if(!i.isIntersecting)continue;const r=i.target,a=this.elementUnits.get(r);a&&a.length>0&&(s.push(...a),this.elementUnits.delete(r)),this.intersection?.unobserve(r)}s.length>0&&this.callbacks.onUnitsVisible(s)},{rootMargin:"420px 0px",threshold:0})),typeof MutationObserver<"u"){const e=s=>{s&&(s.hasAttribute("data-tp-injected")||s.hasAttribute("data-tp-injected-ui")||s.id==="tp-global-style"||s.id==="tp-site-style"||s.closest(Qt)||this.pendingAdded.add(s))};this.mutation=new MutationObserver(s=>{for(const i of s)if(i.type==="childList")for(const r of Array.from(i.addedNodes))r.nodeType===Node.ELEMENT_NODE?e(r):r.nodeType===Node.TEXT_NODE&&(r.nodeValue??"").trim().length>=2&&e(r.parentElement);else if(i.type==="characterData"){const r=i.target.parentElement;if(!r)continue;const a=(i.target.nodeValue??"").trim();(r.closest("[data-tp-host], [data-tp-source-after]")||a.length>=2&&!Xt.test(a))&&e(r)}else i.type==="attributes"&&i.target instanceof HTMLElement&&!i.target.hidden&&e(i.target);this.pendingAdded.size>0&&!this.mutationTimer&&(this.mutationTimer=setTimeout(()=>{this.mutationTimer=null;const i=Array.from(this.pendingAdded).filter(o=>o.isConnected),r=new Set(i),a=i.filter(o=>!Zt(o,r));this.pendingAdded.clear(),a.length>0&&this.callbacks.onSubtreeAdded(a)},220))}),this.mutation.observe(t,{childList:!0,subtree:!0,characterData:!0,attributes:!0,attributeFilter:["hidden"]})}}observeUnits(t){if(!this.intersection){t.length>0&&this.callbacks.onUnitsVisible(t);return}for(const e of t){const s=this.elementUnits.get(e.element);s?s.push(e):(this.elementUnits.set(e.element,[e]),this.intersection.observe(e.element))}}stop(){this.intersection&&(this.intersection.disconnect(),this.intersection=null),this.mutation&&(this.mutation.disconnect(),this.mutation=null),this.mutationTimer&&(clearTimeout(this.mutationTimer),this.mutationTimer=null),this.elementUnits.clear(),this.pendingAdded.clear()}}function Zt(n,t){let e=n.parentElement;for(;e;){if(t.has(e))return!0;e=e.parentElement}return!1}const ut="tp-global-style",K="tp-site-style";class te{constructor(t){this.doc=t}doc;mountedNodes=new Map;units=new Map;hostElements=new Set;styledLiElements=new Set;onRetry;setRetryHandler(t){this.onRetry=t}setDisplayMode(t){const e=this.doc.documentElement;e&&(t==="translatedOnly"?(e.classList.add("tp-mode-only"),e.classList.remove("tp-mode-bilingual")):(e.classList.add("tp-mode-bilingual"),e.classList.remove("tp-mode-only")))}applyDisplayStyle(t,e){let s=this.doc.getElementById(ut);s||(s=this.doc.createElement("style"),s.id=ut,(this.doc.head||this.doc.documentElement).appendChild(s)),s.textContent=ee(t),this.setDisplayMode(e??t.mode)}applySiteExtraCss(t){const e=this.doc.getElementById(K),s=t.trim();if(!s){e?.remove();return}const i=e??this.doc.createElement("style");i.id=K,i.textContent=s,e||(this.doc.head||this.doc.documentElement).appendChild(i)}mountPending(t,e){const s=this.mountedNodes.get(t.id);if(s)return s.classList.remove("tp-error","tp-done"),s.classList.add("tp-loading"),s.textContent="",s;const i=this.doc.createElement("span");i.className=`tp-trans tp-theme-${e} tp-loading notranslate`,i.setAttribute("data-tp-injected","1"),i.setAttribute("data-tp-id",t.id),i.setAttribute("translate","no"),this.captureHostTypography(t.element,i);const r=!!t.customMount||t.insertMode==="after";return t.mountAfterNode?t.element.setAttribute("data-tp-host","split"):r?t.element.setAttribute("data-tp-source-after","1"):t.element.setAttribute("data-tp-host","block"),this.hostElements.add(t.element),this.units.set(t.id,t),this.mountedNodes.set(t.id,i),t.customMount?t.customMount(t,i):t.mountAfterNode&&t.mountAfterNode.parentNode?t.mountAfterNode.parentNode.insertBefore(i,t.mountAfterNode.nextSibling):t.insertMode==="after"&&t.element.parentNode?t.element.parentNode.insertBefore(i,t.element.nextSibling):t.element.appendChild(i),i}updateStreaming(t,e){const s=this.mountedNodes.get(t),i=this.units.get(t);!s||!i||(s.classList.remove("tp-error"),s.classList.add("tp-loading"),e.trim()&&i.element.setAttribute("data-tp-ready","1"),ct(this.doc,s,e,i.link))}markDone(t,e){const s=this.mountedNodes.get(t),i=this.units.get(t);!s||!i||(s.classList.remove("tp-loading","tp-error"),s.classList.add("tp-done"),e.trim()&&i.element.setAttribute("data-tp-ready","1"),ct(this.doc,s,e,i.link))}markError(t,e){const s=this.mountedNodes.get(t),i=this.units.get(t);if(!s)return;i?.element.removeAttribute("data-tp-ready"),s.classList.remove("tp-loading","tp-done"),s.classList.add("tp-error"),s.textContent="";const r=this.doc.createElement("span");r.className="tp-error-text",r.textContent=`\u7FFB\u8BD1\u5931\u8D25\uFF1A${e}`,s.appendChild(r);const a=this.doc.createElement("button");a.type="button",a.className="tp-retry-btn",a.textContent="\u91CD\u8BD5",a.addEventListener("click",o=>{o.preventDefault(),o.stopPropagation();const l=this.units.get(t);l&&this.onRetry&&this.onRetry(l)}),s.appendChild(a)}updateThemeClass(t){for(const e of this.mountedNodes.values())e.classList.remove("tp-theme-subtle","tp-theme-quote","tp-theme-underline","tp-theme-accent"),e.classList.add(`tp-theme-${t}`)}clearAll(){this.doc.documentElement?.classList.remove("tp-mode-only","tp-mode-bilingual");for(const t of this.mountedNodes.values())t.remove();this.mountedNodes.clear(),this.units.clear();for(const t of this.hostElements)t.removeAttribute("data-tp-host"),t.removeAttribute("data-tp-source-after"),t.removeAttribute("data-tp-ready");this.hostElements.clear();for(const t of this.styledLiElements)t.style.removeProperty("--tp-li-fs"),t.style.removeProperty("--tp-li-lh"),t.getAttribute("style")===""&&t.removeAttribute("style");this.styledLiElements.clear(),this.doc.querySelectorAll("[data-tp-injected]").forEach(t=>t.remove()),this.doc.querySelectorAll("[data-tp-host],[data-tp-source-after],[data-tp-ready]").forEach(t=>{t.removeAttribute("data-tp-host"),t.removeAttribute("data-tp-source-after"),t.removeAttribute("data-tp-ready")}),this.doc.getElementById(K)?.remove()}captureHostTypography(t,e){try{const s=this.doc.defaultView;if(!s)return;const i=s.getComputedStyle(t),r=i.fontSize,a=i.lineHeight,o=i.fontWeight,l=t.tagName==="LI"||t.tagName==="SUMMARY";r&&parseFloat(r)>0&&(e.style.setProperty("--tp-host-fs",r),l&&!t.style.getPropertyValue("--tp-li-fs")&&(t.style.setProperty("--tp-li-fs",r),this.styledLiElements.add(t))),a&&a!=="normal"&&parseFloat(a)>0&&(e.style.setProperty("--tp-host-lh",a),l&&!t.style.getPropertyValue("--tp-li-lh")&&(t.style.setProperty("--tp-li-lh",a),this.styledLiElements.add(t))),o&&e.style.setProperty("--tp-host-fw",o)}catch{}}}function ct(n,t,e,s){t.textContent="";let i=t;if(s?.href){const l=n.createElement("a");l.className="tp-trans-link",l.href=s.href,s.target&&(l.target=s.target),s.rel&&(l.rel=s.rel),t.appendChild(l),i=l}const r=/`([^`\n]+)`/g;let a=0,o;for(;(o=r.exec(e))!==null;){o.index>a&&i.appendChild(n.createTextNode(e.slice(a,o.index)));const l=n.createElement("code");l.className="tp-inline-code",l.textContent=o[1]??"",i.appendChild(l),a=o.index+o[0].length}a<e.length&&i.appendChild(n.createTextNode(e.slice(a)))}function ee(n){return`
:root {
  --tp-font-scale: ${n.fontScale};
  --tp-opacity: ${n.opacity};
  --tp-margin-top: ${n.marginTop}em;
}

.tp-trans {
  display: block;
  margin-top: var(--tp-margin-top);
  margin-bottom: 0.25em;
  font-size: calc(1em * var(--tp-font-scale));
  line-height: 1.65;
  font-weight: 400;
  font-style: normal;
  text-decoration: none;
  opacity: var(--tp-opacity);
  color: inherit;
  word-break: break-word;
  white-space: pre-wrap !important;
  box-sizing: border-box;
}

.tp-trans-link {
  color: inherit;
  text-decoration: none;
  white-space: pre-wrap !important;
  cursor: pointer;
}

.tp-trans-link:hover {
  text-decoration: underline;
}

.tp-trans.tp-theme-subtle {
  opacity: calc(var(--tp-opacity) * 0.92);
}

.tp-trans.tp-theme-quote {
  padding-left: 0.65em;
  border-left: 2px solid color-mix(in srgb, currentColor 32%, transparent);
}

.tp-trans.tp-theme-underline {
  padding-bottom: 0.2em;
  border-bottom: 1px dashed color-mix(in srgb, currentColor 28%, transparent);
}

.tp-trans.tp-theme-accent {
  padding: 0.35em 0.6em;
  border-radius: 6px;
  background: color-mix(in srgb, currentColor 6%, transparent);
}

/* ====== \u53CC\u8BED\u6A21\u5F0F\u4E0B\u89E3\u9664\u88AB\u7FFB\u8BD1\u53F6\u5B50\u6807\u9898/\u884C\u5185\u5757\u7684\u884C\u6570\u622A\u65AD ====== */
:is(span, a, h1, h2, h3, h4, p)[data-tp-host="block"][data-tp-ready="1"] {
  max-height: none !important;
  overflow: visible !important;
  -webkit-line-clamp: unset !important;
}

/* ====== \u4EC5\u663E\u793A\u8BD1\u6587\u6A21\u5F0F (translatedOnly) \u65E0\u635F\u9690\u85CF\u539F\u6587 ====== */
html.tp-mode-only [data-tp-source-after="1"][data-tp-ready="1"] {
  display: none !important;
}

html.tp-mode-only [data-tp-host][data-tp-ready="1"] {
  font-size: 0 !important;
  line-height: 0 !important;
  white-space: normal !important;
}

html.tp-mode-only :is(li, summary)[data-tp-host][data-tp-ready="1"]::marker {
  font-size: var(--tp-li-fs, 1rem) !important;
  line-height: var(--tp-li-lh, 1.6) !important;
}

html.tp-mode-only [data-tp-host="block"][data-tp-ready="1"] > :not([data-tp-injected]):not(input[type="checkbox"]) {
  display: none !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > :not([data-tp-injected]):not([data-tp-host]):not(input[type="checkbox"]) {
  display: none !important;
}

html.tp-mode-only :is(li, summary, span)[data-tp-host="block"][data-tp-ready="1"] > .tp-trans,
html.tp-mode-only :is(li, summary)[data-tp-host="split"][data-tp-ready="1"] > .tp-trans:first-of-type {
  display: inline !important;
}

html.tp-mode-only .tp-trans {
  font-size: var(--tp-host-fs, 1rem) !important;
  line-height: var(--tp-host-lh, 1.65) !important;
  font-weight: var(--tp-host-fw, inherit) !important;
  opacity: 1 !important;
  margin-top: 0 !important;
  margin-bottom: 0 !important;
  padding: 0 !important;
  border: none !important;
  background: transparent !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > .tp-trans {
  margin-bottom: 0.55em !important;
}

html.tp-mode-only [data-tp-host="split"][data-tp-ready="1"] > .tp-trans:last-child {
  margin-bottom: 0 !important;
}

.tp-trans.tp-loading:empty::after {
  content: '';
  display: inline-block;
  width: 0.55em;
  height: 0.55em;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.45;
  animation: tp-pulse 1.1s ease-in-out infinite;
}

.tp-trans.tp-loading:not(:empty)::after {
  content: '\u258D';
  margin-left: 2px;
  opacity: 0.45;
  animation: tp-pulse 0.9s steps(2, start) infinite;
}

@keyframes tp-pulse {
  0%, 100% { opacity: 0.2; }
  50% { opacity: 0.75; }
}

.tp-inline-code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.88em;
  padding: 0.08em 0.32em;
  border-radius: 4px;
  background: color-mix(in srgb, currentColor 9%, transparent);
}

.tp-trans.tp-error {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 12px !important;
  line-height: 1.4 !important;
  padding: 3px 8px !important;
  margin-top: 4px !important;
  border-radius: 5px;
  border: 1px solid rgba(239, 68, 68, 0.4) !important;
  background: rgba(239, 68, 68, 0.08) !important;
  color: #ef4444;
  opacity: 0.95 !important;
}

.tp-retry-btn {
  all: unset;
  cursor: pointer;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 600;
  background: rgba(239, 68, 68, 0.16);
  color: inherit;
}

.tp-retry-btn:hover {
  background: rgba(239, 68, 68, 0.28);
}

${n.customCss||""}
`.trim()}const F="translateplug_settings_v1",dt={mode:"bilingual",theme:"quote",fontScale:.94,opacity:.88,marginTop:.35,customCss:""},ht={mode:"bilingual",preferHumanTargetTrack:!0,lookaheadSeconds:105,fontScale:1,bottomPercent:10,backgroundOpacity:.72},A={id:"deepseek-default",name:"DeepSeek Chat",baseUrl:"https://api.deepseek.com/v1",apiKey:"",model:"deepseek-chat",temperature:.2,maxConcurrency:3,batchMaxItems:8,batchMaxChars:1200,systemPrompt:""},pt=[A,{id:"ollama-local",name:"\u672C\u5730 Ollama",baseUrl:"http://localhost:11434/v1",apiKey:"ollama",model:"qwen2.5:7b",temperature:.2,maxConcurrency:2,batchMaxItems:6,batchMaxChars:900,systemPrompt:""}],P={targetLang:"\u7B80\u4F53\u4E2D\u6587",activeProfileId:A.id,profiles:pt,autoTranslateDomains:[],siteRules:[],disabledAdapterIds:[],display:dt,subtitle:ht,capsuleMode:"smart",capsuleTopPercent:62,hiddenCapsuleDomains:[],preserveInlineCode:!0,skipTargetLang:!0};function X(n){if(!n||typeof n!="object")return structuredClone(P);const t=Array.isArray(n.profiles)&&n.profiles.length>0?n.profiles.map(i=>({...A,...i,maxConcurrency:_(i.maxConcurrency,1,8,3),batchMaxItems:_(i.batchMaxItems,1,20,8),batchMaxChars:_(i.batchMaxChars,200,6e3,1200),temperature:b(i.temperature,0,1.5,.2)})):structuredClone(pt),s=t.some(i=>i.id===n.activeProfileId)?n.activeProfileId:t[0]?.id??A.id;return{targetLang:typeof n.targetLang=="string"&&n.targetLang.trim()?n.targetLang.trim():P.targetLang,activeProfileId:s,profiles:t,autoTranslateDomains:Array.isArray(n.autoTranslateDomains)?Array.from(new Set(n.autoTranslateDomains.map(i=>String(i).trim().toLowerCase()).filter(Boolean))):[],siteRules:Array.isArray(n.siteRules)?n.siteRules:[],disabledAdapterIds:Array.isArray(n.disabledAdapterIds)?n.disabledAdapterIds:[],display:{...dt,...n.display??{},mode:n.display?.mode==="translatedOnly"?"translatedOnly":"bilingual",fontScale:b(n.display?.fontScale,.75,1.25,.94),opacity:b(n.display?.opacity,.4,1,.88),marginTop:b(n.display?.marginTop,0,1.5,.35),customCss:typeof n.display?.customCss=="string"?n.display.customCss:""},subtitle:{...ht,...n.subtitle??{},mode:n.subtitle?.mode==="translatedOnly"?"translatedOnly":"bilingual",preferHumanTargetTrack:typeof n.subtitle?.preferHumanTargetTrack=="boolean"?n.subtitle.preferHumanTargetTrack:!0,lookaheadSeconds:_(n.subtitle?.lookaheadSeconds,45,300,105),fontScale:b(n.subtitle?.fontScale,.7,1.5,1),bottomPercent:b(n.subtitle?.bottomPercent,4,82,10),backgroundOpacity:b(n.subtitle?.backgroundOpacity,0,.95,.72)},capsuleMode:n.capsuleMode==="smart"||n.capsuleMode==="always"||n.capsuleMode==="off"?n.capsuleMode:"smart",capsuleTopPercent:b(n.capsuleTopPercent,8,92,62),hiddenCapsuleDomains:Array.isArray(n.hiddenCapsuleDomains)?Array.from(new Set(n.hiddenCapsuleDomains.map(i=>String(i).trim().toLowerCase()).filter(Boolean))):[],preserveInlineCode:typeof n.preserveInlineCode=="boolean"?n.preserveInlineCode:!0,skipTargetLang:typeof n.skipTargetLang=="boolean"?n.skipTargetLang:!0}}function mt(n,t){const e=n.activeProfileId;return n.profiles.find(s=>s.id===e)??n.profiles[0]??A}function d(){try{const n=globalThis;return n.chrome&&"runtime"in n.chrome?!!n.chrome.runtime?.id:!!(E.runtime?.id??!0)}catch{return!1}}function O(n){const t=n instanceof Error?n.message:String(n??"");return/Extension context invalidated|context invalidated/i.test(t)}async function Q(){if(!d())return structuredClone(P);try{const n=await E.storage.local.get(F);return X(n[F])}catch(n){if(O(n))return structuredClone(P);throw n}}async function ne(n){const t=X(n);if(!d())return t;try{await E.storage.local.set({[F]:t})}catch(e){if(!O(e))throw e}return t}async function R(n){const t=await Q(),e=n(t);return ne(e)}function se(n){if(!d())return()=>{};const t=(e,s)=>{if(!d()||s!=="local")return;const i=e[F];i&&n(X(i.newValue))};try{E.storage.onChanged.addListener(t)}catch{return()=>{}}return()=>{try{E.storage.onChanged.removeListener(t)}catch{}}}function _(n,t,e,s){const i=Number(n);return Number.isFinite(i)?Math.max(t,Math.min(e,Math.round(i))):s}function b(n,t,e,s){const i=Number(n);return Number.isFinite(i)?Math.max(t,Math.min(e,i)):s}class ie{settings=null;siteMatch=null;active=!1;port=null;renderer=new te(document);capsule;observer;batcher=null;langMutationObserver=null;langCheckTimer=null;unwatchSettings=null;disposed=!1;scannedElements=new WeakSet;scannedTexts=new WeakMap;pendingIds=new Set;doneIds=new Set;errorIds=new Set;requestItemIds=new Map;unitSeq=0;requestSeq=0;lastError;lastHref=location.href;lastPageKey=J(location.href);constructor(){this.capsule=new Gt(document,{onToggle:()=>{this.toggle().catch(t=>this.handleAsyncError(t))},onToggleDisplayMode:()=>{this.toggleDisplayMode().catch(t=>this.handleAsyncError(t))},onHideForSite:()=>{this.setCapsuleHiddenForCurrentDomain(!0).catch(t=>this.handleAsyncError(t))},onPositionChange:t=>{d()&&R(e=>({...e,capsuleTopPercent:t})).catch(e=>this.handleAsyncError(e))}}),this.renderer.setRetryHandler(t=>{this.active&&(this.errorIds.delete(t.id),this.pendingIds.add(t.id),this.syncCapsuleState(),this.renderer.mountPending(t,this.settings?.display.theme??"quote"),this.dispatchBatch([t]))}),this.observer=new Jt({onUnitsVisible:t=>{if(!d()){this.dispose();return}if(!this.active||!this.batcher)return;const e=this.settings?.display.theme??"quote";for(const s of t){if(!this.active||!this.batcher)break;this.pendingIds.add(s.id),this.renderer.mountPending(s,e),this.batcher.enqueue(s)}this.active&&this.syncCapsuleState()},onSubtreeAdded:t=>{if(!d()){this.dispose();return}if(this.active&&!(location.href!==this.lastHref&&this.handlePossibleSpaNavigation()))for(const e of t){if(!this.active)break;this.scanAndObserve(e)}}})}onSpaNavigate=()=>{this.handlePossibleSpaNavigation()};async init(){if(d()&&(this.settings=await Q(),!(!d()||this.disposed))){if(this.refreshSiteConfig(),this.capsule.setTopPercent(this.settings.capsuleTopPercent),this.syncCapsuleVisibility(),this.setupIdleLangWatcher(),window.addEventListener("yt-navigate-finish",this.onSpaNavigate),window.addEventListener("popstate",this.onSpaNavigate),this.unwatchSettings=se(t=>{if(this.disposed||!d())return;const e=this.settings;if(this.settings=t,this.refreshSiteConfig(),this.capsule.setTopPercent(t.capsuleTopPercent),this.syncCapsuleVisibility(),this.syncCapsuleState(),this.active){this.renderer.applyDisplayStyle(t.display,this.getEffectiveDisplayMode()),this.renderer.updateThemeClass(t.display.theme),this.siteMatch&&this.renderer.applySiteExtraCss(this.siteMatch.rule.extraCss);const s=mt(t);this.batcher?.updateLimits(s.batchMaxItems,s.batchMaxChars),e&&(e.targetLang!==t.targetLang||e.activeProfileId!==t.activeProfileId)&&this.retranslate()}}),d())try{E.runtime.onMessage.addListener(t=>{if(this.disposed||!d())return;const e=t;if(!(!e||typeof e!="object")){if(e.type==="GET_PAGE_STATUS")return Promise.resolve(this.getStatus());if(e.type==="TOGGLE_TRANSLATE")return this.toggle().then(()=>this.getStatus());if(e.type==="TOGGLE_DISPLAY_MODE")return this.toggleDisplayMode().then(()=>this.getStatus());if(e.type==="RETRANSLATE_PAGE")return this.retranslate(),Promise.resolve(this.getStatus());if(e.type==="SET_AUTO_TRANSLATE")return this.setAutoTranslateForCurrentDomain(e.enabled).then(()=>this.getStatus());if(e.type==="SET_CAPSULE_HIDDEN")return this.setCapsuleHiddenForCurrentDomain(e.hidden).then(()=>this.getStatus())}})}catch{return}this.siteMatch?.rule.autoTranslate&&await this.start()}}getStatus(){return{active:this.active,hostname:location.hostname,autoTranslate:!!this.siteMatch?.rule.autoTranslate,translatedCount:this.doneIds.size,pendingCount:this.pendingIds.size,errorCount:this.errorIds.size,matchedAdapterName:this.siteMatch?.rule.adapterName,matchedRuleName:this.siteMatch?.rule.ruleName,displayMode:this.getEffectiveDisplayMode(),capsuleHiddenOnSite:this.isCapsuleHiddenForHost(),lastError:this.lastError}}getEffectiveDisplayMode(){return this.siteMatch?.rule.displayMode??this.settings?.display.mode??"bilingual"}async toggleDisplayMode(){if(!d()){this.handleInvalidatedContext(!0);return}if(!this.active&&document.documentElement.hasAttribute("data-tp-yt-sub-active"))return;const e=this.getEffectiveDisplayMode()==="bilingual"?"translatedOnly":"bilingual",s=this.siteMatch?.userRule?.id,i=s&&this.siteMatch?.userRule?.displayMode&&this.siteMatch.userRule.displayMode!=="inherit";this.settings=await R(r=>i?{...r,siteRules:r.siteRules.map(a=>a.id===s?{...a,displayMode:e}:a)}:{...r,display:{...r.display,mode:e}}),this.refreshSiteConfig(),this.active?this.renderer.setDisplayMode(this.getEffectiveDisplayMode()):await this.start(),this.syncCapsuleState()}async toggle(){if(!d()){this.handleInvalidatedContext(!0);return}this.active?this.stop():await this.start()}retranslate(){if(!d()){this.handleInvalidatedContext(!0);return}if(!this.active){this.start().catch(t=>this.handleAsyncError(t));return}this.stop(),this.start().catch(t=>this.handleAsyncError(t))}async start(){if(this.active||this.disposed)return;if(!d()){this.handleInvalidatedContext(!0);return}if(this.settings||(this.settings=await Q()),this.refreshSiteConfig(),!this.siteMatch||!document.body)return;this.active=!0,this.lastError=void 0,this.lastHref=location.href,this.lastPageKey=J(location.href),this.scannedElements=new WeakSet,this.scannedTexts=new WeakMap,this.pendingIds.clear(),this.doneIds.clear(),this.errorIds.clear(),this.requestItemIds.clear(),this.renderer.applyDisplayStyle(this.settings.display,this.getEffectiveDisplayMode()),this.renderer.applySiteExtraCss(this.siteMatch.rule.extraCss);const t=mt(this.settings);this.batcher=new Ht({windowMs:80,maxItems:t.batchMaxItems,maxChars:t.batchMaxChars,onBatch:e=>this.dispatchBatch(e)}),this.ensurePort(),this.observer.start(document.body),this.scanAndObserve(document.body),this.syncCapsuleVisibility(),this.syncCapsuleState()}stop(){if(this.active){if(this.active=!1,this.observer.stop(),this.batcher?.clear(),this.batcher=null,this.port){try{this.port.disconnect()}catch{}this.port=null}this.renderer.clearAll(),this.scannedElements=new WeakSet,this.scannedTexts=new WeakMap,this.pendingIds.clear(),this.doneIds.clear(),this.errorIds.clear(),this.requestItemIds.clear(),this.lastError=void 0,this.syncCapsuleState(),this.syncCapsuleVisibility()}}isCapsuleHiddenForHost(){if(!this.settings)return!1;const t=location.hostname.toLowerCase();return this.settings.hiddenCapsuleDomains.some(e=>t===e||t.endsWith(`.${e}`))}syncCapsuleState(){this.capsule.setState({active:this.active,loading:this.active&&this.pendingIds.size>0,displayMode:this.getEffectiveDisplayMode()})}syncCapsuleVisibility(){if(!this.settings)return;const t=this.settings.capsuleMode;if(t==="off"||this.isCapsuleHiddenForHost()){this.capsule.hide();return}if(this.active||t==="always"){this.capsule.show();return}Wt(document,this.settings.targetLang).hasForeignContent?this.capsule.show():this.capsule.hide()}setupIdleLangWatcher(){!document.body||typeof MutationObserver>"u"||(this.langMutationObserver?.disconnect(),this.langMutationObserver=new MutationObserver(t=>{if(!d()){this.dispose();return}if(this.active||!this.settings||this.settings.capsuleMode!=="smart"||this.isCapsuleHiddenForHost())return;let e=!1;for(const s of t){for(const i of Array.from(s.addedNodes)){if(i.nodeType!==Node.ELEMENT_NODE)continue;const r=i;if(!(r.hasAttribute("data-tp-injected")||r.hasAttribute("data-tp-injected-ui"))){e=!0;break}}if(e)break}e&&(this.langCheckTimer||(this.langCheckTimer=setTimeout(()=>{this.langCheckTimer=null,this.syncCapsuleVisibility()},480)))}),this.langMutationObserver.observe(document.body,{childList:!0,subtree:!0}))}async setCapsuleHiddenForCurrentDomain(t){const e=location.hostname.toLowerCase();e&&(this.settings=await R(s=>{const i=t?Array.from(new Set([...s.hiddenCapsuleDomains,e])):s.hiddenCapsuleDomains.filter(r=>r!==e);return{...s,hiddenCapsuleDomains:i}}),this.syncCapsuleVisibility())}async setAutoTranslateForCurrentDomain(t){const e=location.hostname.toLowerCase();e&&(this.settings=await R(s=>{const i=t?Array.from(new Set([...s.autoTranslateDomains,e])):s.autoTranslateDomains.filter(r=>r!==e);return{...s,autoTranslateDomains:i}}),this.refreshSiteConfig(),t&&!this.active&&await this.start())}refreshSiteConfig(){if(this.settings)try{this.siteMatch=Rt(new URL(location.href),document,this.settings)}catch{this.siteMatch=null}}scanAndObserve(t){if(!this.active||!this.settings||!this.siteMatch)return;const{adapter:e,rule:s}=this.siteMatch;let i;if(e?.extractUnits?i=e.extractUnits(t,document,s).filter(a=>this.scannedElements.has(a.element)&&!a.mountAfterNode||!D(a.sourceText,{targetLang:this.settings.targetLang,skipTargetLang:this.settings.skipTargetLang})?!1:(a.mountAfterNode||this.scannedElements.add(a.element),!0)):i=ot(t,{rule:s,targetLang:this.settings.targetLang,preserveInlineCode:this.settings.preserveInlineCode,skipTargetLang:this.settings.skipTargetLang,nextId:()=>`tp-u-${++this.unitSeq}`,scannedElements:this.scannedElements,scannedTexts:this.scannedTexts}),e?.mountTranslation){const r=e.mountTranslation;i=i.map(a=>a.customMount?a:{...a,customMount:r})}i.length>0&&this.observer.observeUnits(i)}ensurePort(){if(this.port)return;if(!d()){this.handleInvalidatedContext(!0);return}let t;try{t=E.runtime.connect({name:"tp-translate-stream"})}catch(e){if(O(e)||!d()){this.handleInvalidatedContext(!0);return}throw e}this.port=t,t.onMessage.addListener(e=>{if(!this.active)return;const s=e;this.handleStreamEvent(s)}),t.onDisconnect.addListener(()=>{this.port===t&&(this.port=null)})}dispatchBatch(t){if(!this.active||!this.settings||t.length===0||(this.ensurePort(),!this.port))return;const e=`req-${++this.requestSeq}`;this.requestItemIds.set(e,t.map(i=>i.id));const s={type:"TRANSLATE_BATCH",requestId:e,profileId:this.settings.activeProfileId,pageTitle:document.title,contextHint:this.siteMatch?.rule.contextHint,targetLang:this.settings.targetLang,items:t.map(i=>({id:i.id,text:i.sourceText}))};try{this.port.postMessage(s)}catch(i){this.handleStreamEvent({type:"BATCH_ERROR",requestId:e,error:i instanceof Error?i.message:"\u540E\u53F0\u8FDE\u63A5\u5DF2\u65AD\u5F00\uFF0C\u8BF7\u91CD\u8BD5"})}}handleStreamEvent(t){switch(t.type){case"ITEM_DELTA":this.renderer.updateStreaming(t.itemId,t.text);break;case"ITEM_DONE":this.pendingIds.delete(t.itemId),this.errorIds.delete(t.itemId),this.doneIds.add(t.itemId),this.renderer.markDone(t.itemId,t.text),this.syncCapsuleState();break;case"ITEM_ERROR":this.pendingIds.delete(t.itemId),this.errorIds.add(t.itemId),this.lastError=t.error,this.renderer.markError(t.itemId,t.error),this.syncCapsuleState();break;case"BATCH_DONE":this.requestItemIds.delete(t.requestId),this.syncCapsuleState();break;case"BATCH_ERROR":{this.lastError=t.error;const e=this.requestItemIds.get(t.requestId)??[];this.requestItemIds.delete(t.requestId);for(const s of e)this.doneIds.has(s)||(this.pendingIds.delete(s),this.errorIds.add(s),this.renderer.markError(s,t.error));this.syncCapsuleState();break}}}handlePossibleSpaNavigation(){if(!d())return this.dispose(),!0;this.lastHref=location.href;const t=J(location.href);return t===this.lastPageKey?!1:(this.lastPageKey=t,this.refreshSiteConfig(),this.active?(this.siteMatch?.rule.autoTranslate?this.retranslate():this.stop(),!0):(this.syncCapsuleVisibility(),!0))}handleAsyncError(t){(O(t)||!d())&&this.handleInvalidatedContext(!0)}handleInvalidatedContext(t){this.dispose(),t&&this.capsule.markStale()}dispose(){if(!this.disposed&&(this.disposed=!0,this.active=!1,this.observer.stop(),this.batcher?.clear(),this.batcher=null,this.langMutationObserver?.disconnect(),this.langMutationObserver=null,this.langCheckTimer&&(clearTimeout(this.langCheckTimer),this.langCheckTimer=null),this.unwatchSettings?.(),this.unwatchSettings=null,window.removeEventListener("yt-navigate-finish",this.onSpaNavigate),window.removeEventListener("popstate",this.onSpaNavigate),this.port)){try{this.port.disconnect()}catch{}this.port=null}}}function J(n){try{const t=new URL(n),e=t.hostname.toLowerCase();return(e==="youtube.com"||e.endsWith(".youtube.com"))&&t.pathname==="/watch"?`${t.origin}/watch?v=${t.searchParams.get("v")??""}`:`${t.origin}${t.pathname}${t.search}`}catch{return n}}const re={matches:["<all_urls>"],runAt:"document_idle",main(n){const t=new ie;n.onInvalidated(()=>{t.dispose()}),t.init().catch(()=>{t.dispose()})}};function H(n,...t){}const ae={debug:(...n)=>H(console.debug,...n),log:(...n)=>H(console.log,...n),warn:(...n)=>H(console.warn,...n),error:(...n)=>H(console.error,...n)};var ft=class gt extends Event{static EVENT_NAME=Z("wxt:locationchange");constructor(t,e){super(gt.EVENT_NAME,{}),this.newUrl=t,this.oldUrl=e}};function Z(n){return`${E?.runtime?.id}:content:${n}`}const oe=typeof globalThis.navigation?.addEventListener=="function";function le(n){let t,e=!1;return{run(){e||(e=!0,t=new URL(location.href),oe?globalThis.navigation.addEventListener("navigate",s=>{const i=new URL(s.destination.url);i.href!==t.href&&(window.dispatchEvent(new ft(i,t)),t=i)},{signal:n.signal}):n.setInterval(()=>{const s=new URL(location.href);s.href!==t.href&&(window.dispatchEvent(new ft(s,t)),t=s)},1e3))}}}var ue=class I{static SCRIPT_STARTED_MESSAGE_TYPE=Z("wxt:content-script-started");id;abortController;locationWatcher=le(this);constructor(t,e){this.contentScriptName=t,this.options=e,this.id=Math.random().toString(36).slice(2),this.abortController=new AbortController,this.stopOldScripts(),this.listenForNewerScripts()}get signal(){return this.abortController.signal}abort(t){return this.abortController.abort(t)}get isInvalid(){return E.runtime?.id==null&&this.notifyInvalidated(),this.signal.aborted}get isValid(){return!this.isInvalid}onInvalidated(t){return this.signal.addEventListener("abort",t),()=>this.signal.removeEventListener("abort",t)}block(){return new Promise(()=>{})}setInterval(t,e){const s=setInterval(()=>{this.isValid&&t()},e);return this.onInvalidated(()=>clearInterval(s)),s}setTimeout(t,e){const s=setTimeout(()=>{this.isValid&&t()},e);return this.onInvalidated(()=>clearTimeout(s)),s}requestAnimationFrame(t){const e=requestAnimationFrame((...s)=>{this.isValid&&t(...s)});return this.onInvalidated(()=>cancelAnimationFrame(e)),e}requestIdleCallback(t,e){const s=requestIdleCallback((...i)=>{this.signal.aborted||t(...i)},e);return this.onInvalidated(()=>cancelIdleCallback(s)),s}addEventListener(t,e,s,i){e==="wxt:locationchange"&&this.isValid&&this.locationWatcher.run(),t.addEventListener?.(e.startsWith("wxt:")?Z(e):e,s,{...i,signal:this.signal})}notifyInvalidated(){this.abort("Content script context invalidated"),ae.debug(`Content script "${this.contentScriptName}" context invalidated`)}stopOldScripts(){document.dispatchEvent(new CustomEvent(I.SCRIPT_STARTED_MESSAGE_TYPE,{detail:{contentScriptName:this.contentScriptName,messageId:this.id}})),this.options?.noScriptStartedPostMessage||window.postMessage({type:I.SCRIPT_STARTED_MESSAGE_TYPE,contentScriptName:this.contentScriptName,messageId:this.id},"*")}verifyScriptStartedEvent(t){const e=t.detail?.contentScriptName===this.contentScriptName,s=t.detail?.messageId===this.id;return e&&!s}listenForNewerScripts(){const t=e=>{!(e instanceof CustomEvent)||!this.verifyScriptStartedEvent(e)||this.notifyInvalidated()};document.addEventListener(I.SCRIPT_STARTED_MESSAGE_TYPE,t),this.onInvalidated(()=>document.removeEventListener(I.SCRIPT_STARTED_MESSAGE_TYPE,t))}};function ye(){}function U(n,...t){}const ce={debug:(...n)=>U(console.debug,...n),log:(...n)=>U(console.log,...n),warn:(...n)=>U(console.warn,...n),error:(...n)=>U(console.error,...n)};return(async()=>{try{const{main:n,...t}=re;return await n(new ue("content",t))}catch(n){throw ce.error('The content script "content" crashed on startup!',n),n}})()})();
