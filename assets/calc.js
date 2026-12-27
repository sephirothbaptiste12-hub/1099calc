/* 1099Calc — client-side tax estimators for tax year 2026.
   Mirrors tax_engine.py and state_tax.py. Estimates only: federal, single income
   source, standard deduction, no credits. State tax is a separate simplified
   estimate (22 states); QBI and retirement limits are separate calculators. */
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
  function calcW2(gross, status, pretax) {
    gross = Math.max(0, gross || 0);
    pretax = Math.min(Math.max(0, pretax || 0), gross);
    var ss = EE_SS * Math.min(gross, SS_BASE);
    var med = EE_MED * gross;
    var th = ADDL[status] != null ? ADDL[status] : 200000;
    var addl = ADDL_RATE * Math.max(0, gross - th);
    var fica = ss + med + addl;
    var taxable = Math.max(0, gross - pretax - STD[status]);
    var it = incomeTax(taxable, status);
    return {
      gross: gross, pretax: pretax, socialSecurity: ss, medicare: med + addl,
      fica: fica, incomeTax: it, totalTax: fica + it, takeHome: gross - pretax - fica - it
    };
  }
  var PAY_PERIODS = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 };
  function calcPaycheck(annualGross, status, pretax, frequency, state) {
    var w = calcW2(annualGross, status, pretax);
    var n = PAY_PERIODS[frequency] || 26;
    var st = STATE_BY_CODE[String(state || '').toUpperCase()];
    var agi = Math.max(0, w.gross - w.pretax);
    var stax = st ? stateTax(st.code, agi, Math.max(0, agi - STD[status]), status) : 0;
    var totalTax = w.totalTax + stax;
    var annualNet = w.takeHome - stax;
    return {
      gross: w.gross, pretax: w.pretax, frequency: PAY_PERIODS[frequency] ? frequency : 'biweekly', periods: n,
      fica: w.fica, socialSecurity: w.socialSecurity, medicare: w.medicare,
      incomeTax: w.incomeTax, federalTax: w.totalTax, state: st ? st.code : '', stateName: st ? st.name : '',
      stateTax: stax, totalTax: totalTax, annualNet: annualNet,
      grossPerPeriod: (w.gross - w.pretax) / n, taxPerPeriod: totalTax / n, netPerPeriod: annualNet / n,
      effectiveRate: w.gross > 0 ? totalTax / w.gross : 0
    };
  }
  function salaryToHourly(annual, hoursPerWeek, weeksPerYear) {
    annual = Math.max(0, annual || 0);
    var hpw = Math.max(0, hoursPerWeek == null ? 40 : hoursPerWeek);
    var wpy = Math.max(0, weeksPerYear == null ? 52 : weeksPerYear);
    var hours = hpw * wpy;
    return {
      annual: annual, hoursPerWeek: hpw, weeksPerYear: wpy, workHours: hours,
      hourly: hours > 0 ? annual / hours : 0,
      weekly: annual / 52, biweekly: annual / 26, semimonthly: annual / 24, monthly: annual / 12
    };
  }
  function hourlyToSalary(hourly, hoursPerWeek, weeksPerYear) {
    hourly = Math.max(0, hourly || 0);
    var hpw = Math.max(0, hoursPerWeek == null ? 40 : hoursPerWeek);
    var wpy = Math.max(0, weeksPerYear == null ? 52 : weeksPerYear);
    var hours = hpw * wpy, annual = hourly * hours;
    return {
      hourly: hourly, hoursPerWeek: hpw, weeksPerYear: wpy, workHours: hours,
      annual: annual, monthly: annual / 12, semimonthly: annual / 24, biweekly: annual / 26, weekly: annual / 52
    };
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

  /* ------------------------------------------------------------------ state income tax (mirror of state_tax.py) */
  var STATES = [
    { code: 'AK', name: 'Alaska', kind: 'none' },
    { code: 'FL', name: 'Florida', kind: 'none' },
    { code: 'NV', name: 'Nevada', kind: 'none' },
    { code: 'NH', name: 'New Hampshire', kind: 'none' },
    { code: 'SD', name: 'South Dakota', kind: 'none' },
    { code: 'TN', name: 'Tennessee', kind: 'none' },
    { code: 'TX', name: 'Texas', kind: 'none' },
    { code: 'WA', name: 'Washington', kind: 'none' },
    { code: 'WY', name: 'Wyoming', kind: 'none' },
    { code: 'CO', name: 'Colorado', kind: 'flat', rate: 0.044, start: 'federal_taxable', ded: { single: 0, mfj: 0, hoh: 0 } },
    { code: 'IA', name: 'Iowa', kind: 'flat', rate: 0.038, start: 'federal_taxable', ded: { single: 0, mfj: 0, hoh: 0 } },
    { code: 'IL', name: 'Illinois', kind: 'flat', rate: 0.0495, start: 'agi', ded: { single: 2925, mfj: 5850, hoh: 2925 } },
    { code: 'IN', name: 'Indiana', kind: 'flat', rate: 0.0295, start: 'agi', ded: { single: 1000, mfj: 2000, hoh: 1000 } },
    { code: 'KY', name: 'Kentucky', kind: 'flat', rate: 0.035, start: 'agi', ded: { single: 3360, mfj: 3360, hoh: 3360 } },
    { code: 'LA', name: 'Louisiana', kind: 'flat', rate: 0.03, start: 'agi', ded: { single: 12875, mfj: 25750, hoh: 12875 } },
    { code: 'MA', name: 'Massachusetts', kind: 'brackets', start: 'agi', ded: { single: 4400, mfj: 8800, hoh: 4400 },
      br: { single: [[0, 0.05], [1083150, 0.09]], mfj: [[0, 0.05], [1083150, 0.09]] } },
    { code: 'MI', name: 'Michigan', kind: 'flat', rate: 0.0425, start: 'agi', ded: { single: 5900, mfj: 11800, hoh: 5900 } },
    { code: 'NC', name: 'North Carolina', kind: 'flat', rate: 0.0399, start: 'agi', ded: { single: 12750, mfj: 25500, hoh: 12750 } },
    { code: 'OH', name: 'Ohio', kind: 'brackets', start: 'agi', ded: { single: 0, mfj: 0, hoh: 0 },
      br: { single: [[0, 0], [26050, 0.0275]], mfj: [[0, 0], [26050, 0.0275]] } },
    { code: 'PA', name: 'Pennsylvania', kind: 'flat', rate: 0.0307, start: 'agi', ded: { single: 0, mfj: 0, hoh: 0 } },
    { code: 'CA', name: 'California', kind: 'brackets', start: 'agi', ded: { single: 5540, mfj: 11080, hoh: 11080 },
      br: { single: [[0, 0.01], [11079, 0.02], [26264, 0.04], [41452, 0.06], [57542, 0.08], [72724, 0.093], [371479, 0.103], [445771, 0.113], [742953, 0.123], [1000000, 0.133]],
            mfj: [[0, 0.01], [22158, 0.02], [52528, 0.04], [82904, 0.06], [115084, 0.08], [145448, 0.093], [742958, 0.103], [891542, 0.113], [1000000, 0.123], [1485906, 0.133]] } },
    { code: 'NY', name: 'New York', kind: 'brackets', start: 'agi', ded: { single: 8000, mfj: 16050, hoh: 11200 },
      br: { single: [[0, 0.039], [8500, 0.044], [11700, 0.0515], [13900, 0.054], [80650, 0.059], [215400, 0.0685], [1077550, 0.0965], [5000000, 0.103], [25000000, 0.109]],
            mfj: [[0, 0.039], [17150, 0.044], [23600, 0.0515], [27900, 0.054], [161550, 0.059], [323200, 0.0685], [2155350, 0.0965], [5000000, 0.103], [25000000, 0.109]] } }
  ];
  var STATE_BY_CODE = {};
  for (var sti = 0; sti < STATES.length; sti++) STATE_BY_CODE[STATES[sti].code] = STATES[sti];
  function progressive(base, br) {
    var tax = 0;
    for (var i = 0; i < br.length; i++) {
      if (base <= br[i][0]) break;
      var upper = i + 1 < br.length ? br[i + 1][0] : Infinity;
      tax += (Math.min(base, upper) - br[i][0]) * br[i][1];
    }
    return tax;
  }
  function stateTaxable(st, agi, taxable, status) {
    var base = st.start === 'federal_taxable' ? taxable : agi;
    var ded = st.ded || {};
    var d = ded[status] != null ? ded[status] : (ded.single || 0);
    return Math.max(0, (base || 0) - d);
  }
  function stateTax(code, agi, taxable, status) {
    var st = STATE_BY_CODE[String(code || '').toUpperCase()];
    if (!st || st.kind === 'none') return 0;
    status = (status === 'mfj' || status === 'hoh') ? status : 'single';
    var base = stateTaxable(st, agi, taxable, status);
    if (st.kind === 'flat') return base * st.rate;
    return progressive(base, st.br[status] || st.br.single);
  }
  function calc1099State(gross, expenses, status, state) {
    var r = calc1099(gross, expenses, status);
    var st = STATE_BY_CODE[String(state || '').toUpperCase()];
    var stax = st ? stateTax(st.code, r.agi, r.taxable, status) : 0;
    var total = r.totalTax + stax;
    r.state = st ? st.code : ''; r.stateName = st ? st.name : ''; r.stateTax = stax;
    r.totalWithState = total; r.effectiveRateWithState = r.net > 0 ? total / r.net : 0;
    r.takeHomeWithState = r.takeHome - stax;
    return r;
  }
  /* ------------------------------------------------------------ 2026 retirement limits (IRS Notice 2025-67) */
  function retirementMax(netProfit, age, plan) {
    netProfit = Math.max(0, netProfit || 0);
    age = parseInt(age || 0, 10) || 0;
    plan = String(plan || '').toLowerCase().indexOf('sep') >= 0 ? 'sep' : 'solo401k';
    var se = seTax(netProfit, 'single');
    var comp = Math.max(0, Math.min(360000, netProfit - se.deductibleHalf));
    var out = { plan: plan, age: age, compensation: comp, limit: 72000, deferral: 0, employer: 0, catchup: 0, contribution: 0 };
    if (plan === 'sep') {
      out.employer = Math.min(72000, 0.20 * comp);
      out.contribution = out.employer;
      return out;
    }
    var deferral = Math.min(24500, comp);
    var employer = 0.25 * Math.max(0, comp - deferral);
    var capped = Math.min(72000, deferral + employer);
    employer = Math.max(0, capped - deferral);
    var catchup = 0;
    if (age >= 60 && age <= 63) catchup = 11250; else if (age >= 50) catchup = 8000;
    out.deferral = deferral; out.employer = employer; out.catchup = catchup;
    out.contribution = capped + catchup;
    return out;
  }
  /* ------------------------------------------------------------ QBI deduction (section 199A, 2026) */
  function qbiDeduction(qbi, taxableBefore, status) {
    qbi = Math.max(0, qbi || 0);
    var tb = Math.max(0, taxableBefore || 0);
    var lo = status === 'mfj' ? 403500 : 201750, hi = status === 'mfj' ? 553500 : 276750;
    if (qbi < 1000 || tb <= 0) return 0;
    var base = Math.min(qbi, tb), raw = 0.20 * base;
    if (tb > hi) raw = 0; else if (tb > lo) raw *= Math.max(0, (hi - tb) / (hi - lo));
    return Math.min(tb, Math.max(raw, 400));
  }

  var API = {
    incomeTax: incomeTax, seTax: seTax, calc1099: calc1099, calcQuarterly: calcQuarterly,
    calcW2: calcW2, calc1099TakeHome: calc1099TakeHome, w2Equivalent: w2Equivalent, compare: compare,
    mileageDeduction: mileageDeduction, homeOffice: homeOffice,
    calcPaycheck: calcPaycheck, salaryToHourly: salaryToHourly, hourlyToSalary: hourlyToSalary,
    STATES: STATES, stateTax: stateTax, calc1099State: calc1099State,
    retirementMax: retirementMax, qbiDeduction: qbiDeduction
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
    } else if (kind === 'paycheck') {
      var pk = calcPaycheck(num(field(form, 'gross')), status, num(field(form, 'pretax')), field(form, 'frequency'), field(form, 'state'));
      var freqName = { weekly: 'week', biweekly: 'two weeks', semimonthly: 'semi-monthly check', monthly: 'month' }[pk.frequency] || 'two weeks';
      setOuts(form, {
        netPerPeriod: money(pk.netPerPeriod), grossPerPeriod: money(pk.grossPerPeriod),
        taxPerPeriod: money(pk.taxPerPeriod), annualNet: money(pk.annualNet),
        incomeTax: money(pk.incomeTax), stateTax: money(pk.stateTax), fica: money(pk.fica), totalTax: money(pk.totalTax),
        annualGross: money(pk.gross), effectiveRate: pct(pk.effectiveRate),
        periodLine: 'Estimated take-home pay of ' + money(pk.netPerPeriod) + ' per ' + freqName + ' after about ' + money(pk.taxPerPeriod) + ' in federal tax, FICA' + (pk.state ? ' and ' + pk.stateName + ' state income tax' : '') + '.'
      });
    } else if (kind === 'salary') {
      var sr = salaryToHourly(num(field(form, 'income')), num(field(form, 'hours')), num(field(form, 'weeks')));
      setOuts(form, {
        hourly: money2(sr.hourly), weekly: money(sr.weekly), biweekly: money(sr.biweekly),
        semimonthly: money(sr.semimonthly), monthly: money(sr.monthly), workHours: Math.round(sr.workHours).toLocaleString('en-US')
      });
    } else if (kind === 'hourly') {
      var hr = hourlyToSalary(num(field(form, 'wage')), num(field(form, 'hours')), num(field(form, 'weeks')));
      setOuts(form, {
        annual: money(hr.annual), monthly: money(hr.monthly), biweekly: money(hr.biweekly),
        weekly: money(hr.weekly), semimonthly: money(hr.semimonthly), workHours: Math.round(hr.workHours).toLocaleString('en-US')
      });
    } else if (kind === '1099state') {
      var rs = calc1099State(num(field(form, 'income')), num(field(form, 'expenses')), status, field(form, 'state'));
      setOuts(form, {
        totalTax: money(rs.totalTax), seTax: money(rs.seTax), incomeTax: money(rs.incomeTax),
        stateTax: money(rs.stateTax), totalWithState: money(rs.totalWithState),
        effectiveRate: pct(rs.effectiveRateWithState), quarterly: money(rs.totalWithState / 4),
        takeHome: money(rs.takeHomeWithState)
      });
    } else if (kind === 'retire') {
      var rr = retirementMax(num(field(form, 'income')), num(field(form, 'age')), field(form, 'plan'));
      setOuts(form, {
        compensation: money(rr.compensation), deferral: money(rr.deferral), employer: money(rr.employer),
        catchup: money(rr.catchup), contribution: money(rr.contribution),
        planLine: rr.plan === 'sep'
          ? 'SEP-IRA: 20% of net earnings after the half self-employment tax deduction' + (rr.employer >= 72000 ? ' (capped at $72,000).' : '.')
          : 'Solo 401(k): ' + money(rr.deferral) + ' elective deferral + ' + money(rr.employer) + ' employer profit-sharing' + (rr.catchup > 0 ? ' + ' + money(rr.catchup) + ' catch-up.' : '.')
      });
    } else if (kind === 'qbi') {
      var rq = calc1099(num(field(form, 'income')), num(field(form, 'expenses')), status);
      var ded = qbiDeduction(rq.agi, rq.taxable, status);
      var newTaxable = Math.max(0, rq.taxable - ded);
      var newIt = incomeTax(newTaxable, status);
      var saved = rq.incomeTax - newIt;
      setOuts(form, {
        qbi: money(rq.agi), qbiDeduction: money(ded), taxSaved: money(saved),
        totalWithQbi: money(rq.totalTax - saved),
        qbiLine: ded <= 0
          ? 'No QBI deduction applies at this income under these assumptions (QBI under $1,000, no taxable income, or taxable income above the phase-in range with no W-2 wages).'
          : 'The QBI deduction lowers taxable income by ' + money(ded) + ' and federal income tax by ' + money(saved) + '. Self-employment tax is unchanged.'
      });
    }
  }
  /* Visitor counter: one anonymous count per browser session, kept by Abacus
     (abacus.jasoncameron.dev; free, no account). No cookies. Skipped for local
     files and automated browsers, and hidden if the service cannot be reached. */
  var COUNTER_URL = 'https://abacus.jasoncameron.dev/';
  var COUNTER_NS = 'sephirothbaptiste12-hub';
  var COUNTER_KEY = '1099calc-visits';
  function initVisitCounter() {
    var line = document.getElementById('visit-line');
    var out = document.getElementById('visit-count-n');
    if (!line || !out || !window.fetch || location.protocol === 'file:' || navigator.webdriver) return;
    var counted = false;
    try {
      counted = sessionStorage.getItem('counted1099') === '1';
      if (!counted) sessionStorage.setItem('counted1099', '1');
    } catch (e) { counted = false; }
    fetch(COUNTER_URL + (counted ? 'get/' : 'hit/') + COUNTER_NS + '/' + COUNTER_KEY, { mode: 'cors', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        if (j && typeof j.value === 'number') {
          out.textContent = j.value.toLocaleString('en-US');
          line.hidden = false;
        }
      })
      .catch(function () {});
  }
  /* Page counters: one anonymous Abacus key per key page (1099calc-p-<slug>), hit once
     per browser session, read on later pages. Never blocks the page; no cookies. */
  var PAGE_TRACK = ['1099-tax-calculator', 'quarterly-tax-calculator', 'self-employment-tax-calculator',
    '1099-vs-w2-calculator', '1099-nec-tax-calculator', '1099-k-tax-calculator',
    'mileage-deduction-calculator', 'home-office-deduction-calculator', 'paycheck-calculator',
    '1099-tax-deductions', 'how-are-1099-taxes-calculated', 'quarterly-estimated-tax-due-dates-2026',
    'how-much-to-set-aside-for-taxes-1099', 'self-employment-tax-explained', '1099-nec-vs-1099-k',
    '1099-tax-by-state', 'sep-ira-solo-401k-calculator', 'qbi-deduction-calculator',
    's-corp-vs-sole-proprietor', 'embed', 'about'];
  function initPageCounter() {
    if (!window.fetch || location.protocol === 'file:' || navigator.webdriver) return;
    var seg = location.pathname.replace(/^.*\/1099calc\//, '').split('/')[0] || 'home';
    if (PAGE_TRACK.indexOf(seg) < 0) return;
    var counted = false;
    try {
      counted = sessionStorage.getItem('pc-' + seg) === '1';
      if (!counted) sessionStorage.setItem('pc-' + seg, '1');
    } catch (e) { counted = false; }
    fetch(COUNTER_URL + (counted ? 'get/' : 'hit/') + COUNTER_NS + '/1099calc-p-' + seg,
      { mode: 'cors', cache: 'no-store', keepalive: true }).catch(function () {});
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
    initVisitCounter();
    initPageCounter();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
