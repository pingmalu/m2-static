/*********************************
 * 功能：天梯榜模糊检索（与 app/services/fuzzy_search.py 同一套分值）
 *
 * - 忽略大小写和分隔符：gpt6 / gpt-6 / gpt 6 都能对上 GPT-6
 * - 空格是多个词，每个词都要出现，顺序和位置不限
 * - 型号和厂商一起查，厂商带中文俗称
 * - 长词允许少量错字，按可信度排序，同分再按名次
 *********************************/
(function (root) {
  'use strict';

  var EXACT = 1;
  var PREFIX = 0.94;
  var SPAN = 0.93;
  var START = 0.84;
  var MID = 0.72;
  var DIGIT_CUT = 0.12;
  var VENDOR_SCALE = 0.92;
  var FUZZY_BASE = 0.58;
  var FUZZY_SCALE = 0.32;
  var FUZZY_MIN_LEN = 4;
  var ORDER_CLEAN = 0.18;
  var ORDER_DIRTY = 0.06;
  var ORDER_REV = 0.85;
  var ALL_TITLE = 0.05;

  var BRAND_EXTRA = {
    intel: '英特尔',
    amd: '超威',
    nvidia: '英伟达',
    geforce: '英伟达 nvidia',
    quadro: '英伟达 nvidia',
    radeon: '超威 amd',
    apple: '苹果',
    samsung: '三星',
    microsoft: '微软',
    google: '谷歌',
    amazon: '亚马逊',
    qualcomm: '高通',
    mediatek: '联发科',
    micron: '美光',
    kingston: '金士顿',
    seagate: '希捷',
    toshiba: '东芝',
    kioxia: '铠侠',
    hynix: '海力士',
    western: '西部数据',
    wdc: '西部数据',
    huawei: '华为',
    xiaomi: '小米',
    lenovo: '联想',
    asus: '华硕',
    gigabyte: '技嘉',
    msi: '微星',
    baidu: '百度',
    alibaba: '阿里巴巴 阿里',
    tencent: '腾讯',
    bytedance: '字节跳动 字节',
    deepseek: '深度求索',
    moonshot: '月之暗面',
    zhipu: '智谱',
    iflytek: '科大讯飞 讯飞',
    meta: '脸书',
    minimax: '稀宇',
    stepfun: '阶跃星辰 阶跃',
    meituan: '美团',
    jd: '京东',
    lg: '乐金'
  };

  function fold(text) {
    return String(text || '').normalize('NFKC').toLowerCase();
  }

  function isTokenChar(ch) {
    var code = ch.charCodeAt(0);
    if (code >= 48 && code <= 57) return true;
    if (code >= 97 && code <= 122) return true;
    if (code >= 0x4e00 && code <= 0x9fff) return true;
    return ch.toLowerCase() !== ch.toUpperCase();
  }

  function compact(text) {
    var folded = fold(text);
    var out = '';
    for (var i = 0; i < folded.length; i++) {
      if (isTokenChar(folded.charAt(i))) out += folded.charAt(i);
    }
    return out;
  }

  function tokensOf(text) {
    var folded = fold(text);
    var out = [];
    var buf = '';
    for (var i = 0; i < folded.length; i++) {
      var ch = folded.charAt(i);
      if (isTokenChar(ch)) {
        buf += ch;
      } else if (buf) {
        out.push(buf);
        buf = '';
      }
    }
    if (buf) out.push(buf);
    return out;
  }

  function spansOf(tokens) {
    var spans = [];
    var pos = 0;
    for (var i = 0; i < tokens.length; i++) {
      spans.push([pos, pos + tokens[i].length]);
      pos += tokens[i].length;
    }
    return spans;
  }

  function extraForTokens(tokens) {
    var parts = [];
    var seen = {};
    for (var i = 0; i < tokens.length; i++) {
      var extra = BRAND_EXTRA[tokens[i]];
      if (!extra) continue;
      var pieces = extra.split(' ');
      for (var j = 0; j < pieces.length; j++) {
        if (!seen[pieces[j]]) {
          seen[pieces[j]] = 1;
          parts.push(pieces[j]);
        }
      }
    }
    return parts.join(' ');
  }

  function vendorHaystack(title, vendor) {
    var bits = [];
    var seen = {};
    function add(text) {
      var pieces = String(text || '').split(/\s+/);
      for (var i = 0; i < pieces.length; i++) {
        if (pieces[i] && !seen[pieces[i]]) {
          seen[pieces[i]] = 1;
          bits.push(pieces[i]);
        }
      }
    }
    add(vendor);
    add(extraForTokens(tokensOf(vendor)));
    add(extraForTokens(tokensOf(title).slice(0, 3)));
    return bits.join(' ');
  }

  function prepare(title, vendor) {
    var titleTokens = tokensOf(title);
    var vendorTokens = tokensOf(vendor);
    return {
      titleCompact: compact(title),
      titleTokens: titleTokens,
      titleSpans: spansOf(titleTokens),
      vendorCompact: compact(vendor),
      vendorTokens: vendorTokens,
      vendorSpans: spansOf(vendorTokens)
    };
  }

  function queryWords(query) {
    var text = fold(query).replace(/\u0000/g, ' ');
    var parts = text.split(/\s+/);
    var words = [];
    for (var i = 0; i < parts.length; i++) {
      if (parts[i] && compact(parts[i])) words.push(parts[i]);
    }
    return words;
  }

  function digitCut(cw, compactText, end) {
    return !!(cw && cw.charAt(cw.length - 1) >= '0' && cw.charAt(cw.length - 1) <= '9'
      && end < compactText.length
      && compactText.charAt(end) >= '0' && compactText.charAt(end) <= '9');
  }

  function hasToken(tokens, cw) {
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] === cw) return true;
    }
    return false;
  }

  function literalConfidence(cw, compactText, tokens, spans) {
    if (!cw || !compactText) return 0;
    if (cw === compactText || hasToken(tokens, cw)) return EXACT;
    if (compactText.indexOf(cw) < 0) return 0;
    var starts = {};
    var ends = {};
    for (var s = 0; s < spans.length; s++) {
      starts[spans[s][0]] = 1;
      ends[spans[s][1]] = 1;
    }
    var best = 0;
    var pos = 0;
    while (true) {
      var found = compactText.indexOf(cw, pos);
      if (found < 0) break;
      var end = found + cw.length;
      var score;
      var isPrefix = false;
      for (var k = 0; k < spans.length; k++) {
        if (spans[k][0] === found && end < spans[k][1]) {
          isPrefix = true;
          break;
        }
      }
      if (isPrefix) score = PREFIX;
      else if (starts[found] && ends[end]) score = SPAN;
      else if (starts[found]) score = START;
      else score = MID;
      if (digitCut(cw, compactText, end)) score -= DIGIT_CUT;
      if (score > best) best = score;
      pos = found + 1;
    }
    return best;
  }

  function osa(left, right, maxDist) {
    if (left === right) return 0;
    var la = left.length;
    var lb = right.length;
    if (Math.abs(la - lb) > maxDist) return maxDist + 1;
    var prev2 = null;
    var prev = [];
    for (var n = 0; n <= lb; n++) prev.push(n);
    for (var i = 1; i <= la; i++) {
      var cur = [i];
      for (var pad = 0; pad < lb; pad++) cur.push(0);
      var rowBest = cur[0];
      var ca = left.charAt(i - 1);
      for (var j = 1; j <= lb; j++) {
        var cost = ca === right.charAt(j - 1) ? 0 : 1;
        var val = prev[j - 1] + cost;
        var ins = cur[j - 1] + 1;
        var del = prev[j] + 1;
        if (ins < val) val = ins;
        if (del < val) val = del;
        if (prev2 && i > 1 && j > 1 && ca === right.charAt(j - 2) && left.charAt(i - 2) === right.charAt(j - 1)) {
          var trans = prev2[j - 2] + 1;
          if (trans < val) val = trans;
        }
        cur[j] = val;
        if (val < rowBest) rowBest = val;
      }
      if (rowBest > maxDist) return maxDist + 1;
      prev2 = prev;
      prev = cur;
    }
    return prev[lb] <= maxDist ? prev[lb] : maxDist + 1;
  }

  function digitsOf(text) {
    var out = '';
    for (var i = 0; i < text.length; i++) {
      var ch = text.charAt(i);
      if (ch >= '0' && ch <= '9') out += ch;
    }
    return out;
  }

  function fuzzyConfidence(cw, tokens) {
    if (cw.length < FUZZY_MIN_LEN || !tokens.length) return 0;
    var maxDist = cw.length <= 8 ? 1 : 2;
    var best = maxDist + 1;
    var cands = tokens.slice();
    var width, i;
    for (width = 2; width <= 3; width++) {
      if (tokens.length < width) break;
      for (i = 0; i <= tokens.length - width; i++) {
        cands.push(tokens.slice(i, i + width).join(''));
      }
    }
    var queryDigits = digitsOf(cw);
    for (i = 0; i < cands.length; i++) {
      // 版本号里的数字不能靠错字改掉：gpt6 不能模糊成 gpt5
      if (digitsOf(cands[i]) !== queryDigits) continue;
      if (Math.abs(cands[i].length - cw.length) > maxDist) continue;
      var dist = osa(cw, cands[i], maxDist);
      if (dist < best) {
        best = dist;
        if (best === 0) break;
      }
    }
    if (best > maxDist) return 0;
    return FUZZY_BASE + FUZZY_SCALE * (1 - best / Math.max(cw.length, 1));
  }

  function fieldConfidence(cw, compactText, tokens, spans, allowFuzzy) {
    var literal = literalConfidence(cw, compactText, tokens, spans);
    if (literal > 0 || !allowFuzzy) return literal;
    return fuzzyConfidence(cw, tokens);
  }

  function orderBonus(words, titleCompact) {
    if (!titleCompact) return 0;
    var pieces = [];
    for (var i = 0; i < words.length; i++) {
      var piece = compact(words[i]);
      if (piece) pieces.push(piece);
    }
    function bonus(needle, scale) {
      if (!needle || titleCompact.indexOf(needle) < 0) return 0;
      var pos = 0;
      var dirty = true;
      while (true) {
        var found = titleCompact.indexOf(needle, pos);
        if (found < 0) break;
        if (!digitCut(needle, titleCompact, found + needle.length)) {
          dirty = false;
          break;
        }
        pos = found + 1;
      }
      return scale * (dirty ? ORDER_DIRTY : ORDER_CLEAN);
    }
    var forward = bonus(pieces.join(''), 1);
    var reverse = 0;
    if (pieces.length === 2) reverse = bonus(pieces[1] + pieces[0], ORDER_REV);
    return forward >= reverse ? forward : reverse;
  }

  function matchScore(words, doc, allowFuzzy) {
    if (!words.length) return null;
    var confs = [];
    var titleHits = 0;
    for (var i = 0; i < words.length; i++) {
      var cw = compact(words[i]);
      if (!cw) continue;
      var titleScore = fieldConfidence(cw, doc.titleCompact, doc.titleTokens, doc.titleSpans, allowFuzzy);
      var vendorScore = fieldConfidence(cw, doc.vendorCompact, doc.vendorTokens, doc.vendorSpans, allowFuzzy) * VENDOR_SCALE;
      var score = titleScore >= vendorScore ? titleScore : vendorScore;
      if (score <= 0) return null;
      confs.push(score);
      if (titleScore > 0 && titleScore >= vendorScore) titleHits++;
    }
    if (!confs.length) return null;
    var sum = 0;
    var min = confs[0];
    for (var c = 0; c < confs.length; c++) {
      sum += confs[c];
      if (confs[c] < min) min = confs[c];
    }
    var base = min * 0.7 + (sum / confs.length) * 0.3;
    base += orderBonus(words, doc.titleCompact);
    if (titleHits === confs.length) base += ALL_TITLE;
    return base;
  }

  function bestIndices(docs, query, limit, ranks) {
    var words = queryWords(query);
    if (!words.length || !docs || !docs.length) return [];
    var cap = limit > 0 ? limit : 50;
    var found = [];
    var missed = [];
    var bestLiteral = 0;
    var i;
    // 已有从词首开始的字面命中时，不再对全表做错字比对
    for (i = 0; i < docs.length; i++) {
      var score = matchScore(words, docs[i], false);
      if (score == null) {
        missed.push(i);
        continue;
      }
      if (score > bestLiteral) bestLiteral = score;
      found.push({ score: score, rank: ranks ? ranks[i] : i, idx: i });
    }
    var longWord = false;
    for (i = 0; i < words.length; i++) {
      if (compact(words[i]).length >= FUZZY_MIN_LEN) longWord = true;
    }
    if (bestLiteral < START && longWord) {
      for (i = 0; i < missed.length; i++) {
        var idx = missed[i];
        var fuzzyScore = matchScore(words, docs[idx], true);
        if (fuzzyScore == null) continue;
        found.push({ score: fuzzyScore, rank: ranks ? ranks[idx] : idx, idx: idx });
      }
    }
    found.sort(function (a, b) {
      if (a.score !== b.score) return b.score - a.score;
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.idx - b.idx;
    });
    var out = [];
    var n = found.length < cap ? found.length : cap;
    for (var j = 0; j < n; j++) out.push(found[j].idx);
    return out;
  }

  root.FuzzySearch = {
    prepare: prepare,
    vendorHaystack: vendorHaystack,
    bestIndices: bestIndices
  };
})(typeof window !== 'undefined' ? window : globalThis);
