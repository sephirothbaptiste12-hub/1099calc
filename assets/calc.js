/* 1099Calc — client-side federal tax estimators for tax year 2026.
   Mirrors tax_engine.py. Estimates only: federal, single income source,
   standard deduction, no QBI deduction, no credits, no state tax. */
(function () {
  'use strict';

  var STD = { single: 16100, mfj: 32200, hoh: 24150 };
  var BR = {
    single: [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]],
    mfj: [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]],
    hoh: [[17700, 0.10], [67450, 0.12], [105700, 0.22], [201750, 0.24], [256200, 0.32], [640600, 0.35], [Infinity, 0.37]]
  };
  var ADDL = { single: 200000, mfj: 250000, hoh: 200000 };
  var SS_BASE = 184500, SS_RATE = 0.124, MED_RATE = 0.029, ADDL_RATE = 0.009;
  var NE_FACTOR = 0.9235, SE_MIN = 400;
  var EE_SS = 0.062, EE_MED = 0.0145;

  function num(v) {
    var n = parseFloat(String(v == null ? '' : v).replace(/[^0-9.\-]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function incomeTax(taxable, status) {
    taxable = Math.max(0, taxable || 0);
    var br = BR[status] || BR.single, tax = 0, lower = 0;
    for (var i = 0; i < br.length; i++) {
      var upper = br[i][0], rate = br[i][1];
      if (taxable > lower) tax += (Math.min(taxable, upper) - lower) * rate;
      lower = upper;
      if (taxable <= upper) break;
    }
    return tax;
  }
  function seTax(net, status, wages) {
    net = Math.max(0, net || 0); wages = Math.max(0, wages || 0);
    var out = { netEarnings: 0, socialSecurity: 0, medicare: 0, addlMedicare: 0, total: 0, deductibleHalf: 0 };
    if (net <= 0) return out;
    var ne = NE_FACTOR * net;
    if (ne < SE_MIN) return out;
    var baseLeft = Math.max(0, SS_BASE - wages);
    var ss = SS_RATE * Math.min(ne, baseLeft);
    var med = MED_RATE * ne;
    var th = ADDL[status] != null ? ADDL[status] : 200000;
    var addl = ADDL_RATE * Math.max(0, wages + ne - th);
    var total = ss + med + addl;
    out.netEarnings = ne; out.socialSecurity = ss; out.medicare = med;
    out.addlMedicare = addl; out.total = total; out.deductibleHalf = total / 2;
    return out;
  }
  function calc1099(gross, expenses, status) {
    gross = Math.max(0, gross || 0); expenses = Math.max(0, expenses || 0);
    var net = Math.max(0, gross - expenses);
    var se = seTax(net, status);
    var agi = net - se.deductibleHalf;
    var taxable = Math.max(0, agi - STD[status]);
    var it = incomeTax(taxable, status);
    var total = it + se.total;
    return {
      gross: gross, expenses: expenses, net: net, netEarnings: se.netEarnings,
      socialSecurity: se.socialSecurity, medicare: se.medicare, addlMedicare: se.addlMedicare,
      seTax: se.total, seDeduction: se.deductibleHalf, agi: agi, taxable: taxable,
      incomeTax: it, totalTax: total, effectiveRate: net > 0 ? total / net : 0,
      quarterly: total / 4, takeHome: net - total
    };
  }
  function calcQuarterly(net1099, w2wages, withholding, status) {
    var net = Math.max(0, net1099 || 0), wages = Math.max(0, w2wages || 0), wh = Math.max(0, withholding || 0);
    var se = seTax(net, status, wages);
    var agi = wages + net - se.deductibleHalf;
    var taxable = Math.max(0, agi - STD[status]);
    var it = incomeTax(taxable, status);
    var total = it + se.total;
    var remaining = Math.max(0, total - wh);
    return {
      net1099: net, w2wages: wages, withholding: wh, seTax: se.total, incomeTax: it,
      totalTax: total, remaining: remaining, perQuarter: remaining / 4,
      coveredByWithholding: remaining <= 0
    };
  }
  function calcW2(gross, status) {
    gross = Math.max(0, gross || 0);
    var ss = EE_SS * Math.min(gross, SS_BASE);
    var med = EE_MED * gross;
    var th = ADDL[status] != null ? ADDL[status] : 200000;
    var addl = ADDL_RATE * Math.max(0, gross - th);
    var fica = ss + med + addl;
    var taxable = Math.max(0, gross - STD[status]);
    var it = incomeTax(taxable, status);
    return { gross: gross, fica: fica, incomeTax: it, totalTax: fica + it, takeHome: gross - fica - it };
  }
  function calc1099TakeHome(gross, expenses, status) {
    var r = calc1099(gross, expenses, status);
    return { gross: r.gross, net: r.net, seTax: r.seTax, incomeTax: r.incomeTax, totalTax: r.totalTax, takeHome: r.takeHome };
  }
  function w2Equivalent(w2gross, expenses, status) {
    var target = calcW2(w2gross, status).takeHome;
    var lo = Math.max(0, w2gross || 0), hi = Math.max(1000, (w2gross || 0) * 3);
    for (var i = 0; i < 80; i++) {
      var mid = (lo + hi) / 2;
      if (calc1099TakeHome(mid, expenses, status).takeHome < target) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }
  function compare(amount, expenses, status) {
    amount = Math.max(0, amount || 0); expenses = Math.max(0, expenses || 0);
    var w2 = calcW2(amount, status), c = calc1099TakeHome(amount, expenses, status);
    return {
      amount: amount, expenses: expenses, w2TakeHome: w2.takeHome, w2Tax: w2.totalTax,
      contractorTakeHome: c.takeHome, contractorTax: c.totalTax,
      difference: c.takeHome - w2.takeHome,
      equivalent1099Gross: w2Equivalent(amount, expenses, status)
    };
  }

  var MILEAGE_H1 = 0.725, MILEAGE_H2 = 0.76;
  function mileageDeduction(m1, m2) {
    m1 = Math.max(0, m1 || 0); m2 = Math.max(0, m2 || 0);
    var d1 = m1 * MILEAGE_H1, d2 = m2 * MILEAGE_H2, total = d1 + d2, miles = m1 + m2;
    return {
      milesJanJun: m1, milesJulDec: m2, totalMiles: miles,
      firstHalf: d1, secondHalf: d2, total: total,
      averageRate: miles > 0 ? total / miles : 0
    };
  }

  var HO_RATE = 5, HO_MAX_SQFT = 300;
  function homeOffice(officeSqft, homeSqft, homeExpenses) {
    var office = Math.max(0, officeSqft || 0), home = Math.max(0, homeSqft || 0), exp = Math.max(0, homeExpenses || 0);
    var used = Math.min(office, HO_MAX_SQFT);
    var simplified = used * HO_RATE;
    var share = home > 0 ? Math.min(1, office / home) : 0;
    var actual = exp * share;
    return {
      officeSqft: office, homeSqft: home, sqftUsed: used, businessShare: share,
      simplified: simplified, actual: actual, best: Math.max(simplified, actual),
      method: simplified >= actual ? 'simplified' : 'actual'
    };
  }

  var API = {
    incomeTax: incomeTax, seTax: seTax, calc1099: calc1099, calcQuarterly: calcQuarterly,
    calcW2: calcW2, calc1099TakeHome: calc1099TakeHome, w2Equivalent: w2Equivalent, compare: compare,
    mileageDeduction: mileageDeduction, homeOffice: homeOffice
  };
  if (typeof window !== 'undefined') window.TaxCalc = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;

  if (typeof document === 'undefined') return;

  function money(x) {
    x = Math.round(x || 0);
    return (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US');
  }
  function money2(x) {
    x = x || 0;
    return (x < 0 ? '-' : '') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function pct(x) { return ((x || 0) * 100).toFixed(1) + '%'; }

  function field(form, name) {
    var el = form.querySelector('[name="' + name + '"]');
    return el ? el.value : '';
  }
  function setOuts(form, values) {
    Object.keys(values).forEach(function (key) {
      var els = form.querySelectorAll('[data-out="' + key + '"]');
      for (var i = 0; i < els.length; i++) els[i].textContent = values[key];
    });
  }
  function run(form) {
    var kind = form.getAttribute('data-calc');
    var status = field(form, 'status') || 'single';
    if (!STD[status]) status = 'single';
    if (kind === '1099') {
      var r = calc1099(num(field(form, 'income')), num(field(form, 'expenses')), status);
      setOuts(form, {
        incomeTax: money(r.incomeTax), seTax: money(r.seTax), totalTax: money(r.totalTax),
        effectiveRate: pct(r.effectiveRate), quarterly: money(r.quarterly),
        takeHome: money(r.takeHome), netProfit: money(r.net),
        netEarnings: money(r.netEarnings), taxable: money(r.taxable),
        seDeduction: money(r.seDeduction), agi: money(r.agi)
      });
    } else if (kind === 'quarterly') {
      var q = calcQuarterly(num(field(form, 'income')), num(field(form, 'wages')), num(field(form, 'withholding')), status);
      setOuts(form, {
        incomeTax: money(q.incomeTax), seTax: money(q.seTax), totalTax: money(q.totalTax),
        withholding: money(q.withholding), remaining: money(q.remaining),
        perQuarter: money(q.perQuarter), perQuarter2: money2(q.perQuarter),
        statusLine: q.coveredByWithholding ? 'Your withholding covers the estimate — no quarterly payments needed.' : 'Pay about ' + money(q.perQuarter) + ' four times a year.'
      });
    } else if (kind === 'se') {
      var s = seTax(num(field(form, 'net')), status, num(field(form, 'wages')));
      setOuts(form, {
        netEarnings: money(s.netEarnings), socialSecurity: money(s.socialSecurity),
        medicare: money(s.medicare), addlMedicare: money(s.addlMedicare),
        seTax: money(s.total), seDeduction: money(s.deductibleHalf),
        effectiveOnNet: pct(s.total / Math.max(1, num(field(form, 'net'))))
      });
    } else if (kind === 'compare') {
      var c = compare(num(field(form, 'amount')), num(field(form, 'expenses')), status);
      setOuts(form, {
        w2TakeHome: money(c.w2TakeHome), w2Tax: money(c.w2Tax),
        contractorTakeHome: money(c.contractorTakeHome), contractorTax: money(c.contractorTax),
        difference: money(c.difference), equivalent1099Gross: money(c.equivalent1099Gross),
        diffLine: c.difference < 0
          ? 'At the same gross pay, the W-2 job leaves you ' + money(-c.difference) + ' more after federal tax.'
          : 'At the same gross pay, the 1099 gig leaves you ' + money(c.difference) + ' more after federal tax.'
      });
    } else if (kind === 'mileage') {
      var md = mileageDeduction(num(field(form, 'miles1')), num(field(form, 'miles2')));
      setOuts(form, {
        totalDeduction: money(md.total), firstHalf: money(md.firstHalf), secondHalf: money(md.secondHalf),
        totalMiles: Math.round(md.totalMiles).toLocaleString('en-US'),
        averageRate: (Math.round(md.averageRate * 10000) / 100) + '¢'
      });
    } else if (kind === 'homeoffice') {
      var ho = homeOffice(num(field(form, 'office')), num(field(form, 'home')), num(field(form, 'expenses')));
      setOuts(form, {
        simplified: money(ho.simplified), actual: money(ho.actual), best: money(ho.best),
        sqftUsed: Math.round(ho.sqftUsed).toLocaleString('en-US'),
        share: (ho.businessShare * 100).toFixed(1) + '%',
        methodLine: ho.officeSqft <= 0
          ? 'Enter your office square footage to compare the two methods.'
          : (ho.method === 'simplified'
            ? 'The simplified method gives the bigger deduction: ' + money(ho.simplified) + '.'
            : 'The actual expense method gives the bigger deduction: ' + money(ho.actual) + '.')
      });
    }
  }
  function init() {
    var forms = document.querySelectorAll('form[data-calc]');
    for (var i = 0; i < forms.length; i++) {
      (function (form) {
        form.addEventListener('input', function () { run(form); });
        form.addEventListener('submit', function (e) { e.preventDefault(); run(form); });
        run(form);
      })(forms[i]);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
