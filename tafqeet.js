/* تفقيط: تحويل المبالغ الرقمية إلى كلمات عربية — يُستخدم في وثيقة العقد */
(function (global) {
  'use strict';

  var ONES = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  var TEENS = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  var TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  var HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة'];
  var SCALES = [
    { one: 'ألف', two: 'ألفان', few: 'آلاف', many: 'ألف' },
    { one: 'مليون', two: 'مليونان', few: 'ملايين', many: 'مليون' },
    { one: 'مليار', two: 'ملياران', few: 'مليارات', many: 'مليار' }
  ];

  function under1000(n) {
    var parts = [];
    var h = Math.floor(n / 100);
    var r = n % 100;
    if (h) parts.push(HUNDREDS[h]);
    if (r) {
      if (r < 10) parts.push(ONES[r]);
      else if (r < 20) parts.push(TEENS[r - 10]);
      else {
        var u = r % 10;
        if (u) parts.push(ONES[u]);
        parts.push(TENS[Math.floor(r / 10)]);
      }
    }
    return parts;
  }

  function groupWords(g, index) {
    var scale = SCALES[index];
    if (g === 1) return scale.one;
    if (g === 2) return scale.two;
    var w = under1000(g).join(' و');
    if (g >= 3 && g <= 10) return w + ' ' + scale.few;
    return w + ' ' + scale.many;
  }

  function words(value) {
    var n = Math.floor(Math.abs(Number(value) || 0));
    if (n === 0) return 'صفر';
    if (n >= 1e12) return String(n);
    var groups = [];
    var idx = 0;
    while (n > 0 && idx <= SCALES.length) {
      var g = n % 1000;
      if (g) {
        if (idx === 0) groups.unshift(under1000(g).join(' و'));
        else groups.unshift(groupWords(g, idx - 1));
      }
      n = Math.floor(n / 1000);
      idx += 1;
    }
    return groups.join(' و');
  }

  function amount(value) {
    var total = Math.round((Number(value) || 0) * 100) / 100;
    var pounds = Math.floor(total);
    var piasters = Math.round((total - pounds) * 100);
    var text;
    if (pounds === 0) text = 'صفر جنيه مصري';
    else if (pounds === 1) text = 'جنيه مصري واحد';
    else if (pounds === 2) text = 'جنيهان مصريان';
    else text = words(pounds) + ' جنيه مصري';
    if (piasters === 1) text += ' وقرش واحد';
    else if (piasters === 2) text += ' وقرشان';
    else if (piasters > 2) text += ' و' + words(piasters) + ' قرشًا';
    return 'فقط ' + text + ' لا غير';
  }

  global.Tafqeet = { words: words, amount: amount };
})(window);
