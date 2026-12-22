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

  /* construct: العدد مضاف إلى ما بعده مباشرة، فتُحذف نون المثنى: «مئتا ألف»، «ألفا جنيه» */
  function groupWords(g, index, construct) {
    var scale = SCALES[index], r = g % 100;
    if (g === 1) return scale.one;
    if (g === 2) return construct ? scale.two.slice(0, -1) : scale.two;
    var unit = r >= 3 && r <= 10 ? scale.few : r > 10 && !construct ? scale.many + 'ًا' : scale.many;
    return hundreds(g) + ' ' + unit;
  }
  function hundreds(g) { return under1000(g).join(' و').replace(/^مئتان$/, 'مئتا'); }

  function words(value, construct) {
    var n = Math.floor(Math.abs(Number(value) || 0));
    if (n === 0) return 'صفر';
    if (n >= 1e12) return String(n);
    var groups = [];
    for (var idx = 0; n > 0; idx += 1) {
      var g = n % 1000;
      var last = !groups.length;
      if (g) {
        if (idx === 0) groups.unshift(construct ? hundreds(g) : under1000(g).join(' و'));
        else groups.unshift(groupWords(g, idx - 1, construct && last));
      }
      n = Math.floor(n / 1000);
    }
    return groups.join(' و');
  }

  /* المعدود: 3–10 جمع مجرور، 11–99 مفرد منصوب، وما عداهما مفرد مجرور */
  function counted(n, forms) {
    if (n === 1) return forms.one;
    if (n === 2) return forms.two;
    var r = n % 100;
    if (r >= 3 && r <= 10) return words(n) + ' ' + forms.few;
    if (r > 10) return words(n) + ' ' + forms.many;
    return words(n, true) + ' ' + forms.base;
  }
  var POUND = { one: 'جنيه مصري واحد', two: 'جنيهان مصريان', few: 'جنيهات مصرية', many: 'جنيهًا مصريًا', base: 'جنيه مصري' };
  var PIASTER = { one: 'قرش واحد', two: 'قرشان', few: 'قروش', many: 'قرشًا', base: 'قرش' };

  function amount(value) {
    var total = Math.round((Number(value) || 0) * 100);
    var pounds = Math.floor(total / 100);
    var piasters = total % 100;
    var parts = [];
    if (pounds) parts.push(counted(pounds, POUND));
    if (piasters) parts.push(counted(piasters, PIASTER));
    return 'فقط ' + (parts.join(' و') || 'صفر جنيه مصري') + ' لا غير';
  }

  global.Tafqeet = { words: words, amount: amount };
})(window);
