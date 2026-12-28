/* Maxx Lead Attribution v1.0 — 2026-12-25
   Drop-in for WordPress (Realty/MaxxLogix), static microsites, any HTML page.
   Captures first-touch + last-touch UTM/click IDs (90 days), decorates
   outbound links to main sites, fills hidden form fields, fires GA4 events.
   NEVER sends name/email/phone/message to GA4. No PII in events, ever.
   Config (set before loading): window.MAXX_ATTR = { brand:'maxxlogix'|'maxxcity',
     site:'digitalblackholes.com', destinations:['maxxlogix.com'] } */
(function () {
  'use strict';
  var CFG = window.MAXX_ATTR || {};
  var BRAND = CFG.brand || 'unknown';
  var SITE = CFG.site || location.hostname.replace(/^www\./, '');
  var DEST = CFG.destinations || ['maxxcityhomes.com', 'maxxcityrealty.com', 'maxxlogix.com'];
  var TTL = 90 * 24 * 3600 * 1000;
  var KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
              'gclid', 'fbclid', 'msclkid', 'ttclid', 'li_fat_id'];
  function clean(v) { return (v || '').toString().trim().toLowerCase().replace(/\s+/g, '_').slice(0, 120); }
  function read(k) { try { var r = JSON.parse(localStorage.getItem(k) || 'null');
    return r && (Date.now() - r.ts < TTL) ? r : null; } catch (e) { return null; } }
  function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }

  var q = new URLSearchParams(location.search);
  var touch = { ts: Date.now(), landing_page: location.pathname, referrer: document.referrer || '' };
  var hasUtm = false;
  KEYS.forEach(function (k) { var v = q.get(k); if (v) { touch[k] = clean(v); if (k.indexOf('utm_') === 0) hasUtm = true; } });
  if (!hasUtm && document.referrer) {
    try { var r = new URL(document.referrer);
      if (r.hostname !== location.hostname) {
        touch.utm_source = touch.utm_source || clean(r.hostname.replace(/^www\./, ''));
        touch.utm_medium = touch.utm_medium || 'referral';
      } } catch (e) {}
  }
  if (!read('maxx_attr_first')) write('maxx_attr_first', touch);
  if (hasUtm || touch.referrer) write('maxx_attr_last', touch);
  else if (!read('maxx_attr_last')) write('maxx_attr_last', touch);

  function snapshot() {
    var f = read('maxx_attr_first') || {}, l = read('maxx_attr_last') || {};
    var out = { brand: BRAND, source_site: SITE, page: location.pathname };
    KEYS.forEach(function (k) { out['first_' + k] = f[k] || ''; out['last_' + k] = l[k] || ''; });
    out.first_landing_page = f.landing_page || ''; out.last_landing_page = l.landing_page || '';
    out.first_referrer = f.referrer || ''; out.last_referrer = l.referrer || '';
    return out;
  }
  window.MaxxAttribution = { snapshot: snapshot };

  function fire(name, params) {
    var p = Object.assign({}, snapshot(), params || {});
    // strip empties + any accidental PII keys
    Object.keys(p).forEach(function (k) {
      if (!p[k] || /name|email|phone|message|address/i.test(k)) delete p[k];
    });
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push(Object.assign({ event: name }, p));
    if (typeof window.gtag === 'function') window.gtag('event', name, p);
  }
  window.MaxxAttribution.fire = fire;

  // Decorate outbound links to main destinations so the microsite gets credit.
  // Existing UTMs on the link win; otherwise last-touch UTMs, else microsite defaults.
  function decorate(a) {
    try {
      var u = new URL(a.href);
      if (!DEST.some(function (d) { return u.hostname === d || u.hostname.endsWith('.' + d); })) return;
      var l = read('maxx_attr_last') || {};
      var set = function (k, v) { if (v && !u.searchParams.get(k)) u.searchParams.set(k, v); };
      set('utm_source', l.utm_source || clean(SITE));
      set('utm_medium', l.utm_medium || 'microsite_referral');
      set('utm_campaign', l.utm_campaign || (BRAND === 'maxxlogix' ? 'q1_2027_prove_predict_protect' : 'space_coast_leads'));
      set('utm_content', a.getAttribute('data-cta') || clean(a.textContent).slice(0, 60));
      ['gclid', 'fbclid', 'msclkid'].forEach(function (k) { set(k, l[k]); });
      a.href = u.toString();
    } catch (e) {}
  }

  // Fill hidden fields (create them if the form builder allows unknown fields;
  // otherwise add fields named attr_* in the builder — see README).
  function fillForms() {
    var s = snapshot();
    document.querySelectorAll('form').forEach(function (form) {
      Object.keys(s).forEach(function (k) {
        var name = 'attr_' + k;
        var el = form.querySelector('[name="' + name + '"]');
        if (!el && form.hasAttribute('data-maxx-attr')) {
          el = document.createElement('input');
          el.type = 'hidden'; el.name = name; form.appendChild(el);
        }
        if (el) el.value = s[k];
      });
    });
  }

  function bind() {
    document.querySelectorAll('a[href]').forEach(function (a) {
      decorate(a);
      a.addEventListener('click', function () {
        if (a.href.indexOf('tel:') === 0) fire('click_to_call', { cta: a.getAttribute('data-cta') || 'phone' });
        else if (a.href.indexOf('mailto:') === 0) fire('email_click', { cta: a.getAttribute('data-cta') || 'email' });
        else if (DEST.some(function (d) { return a.hostname === d || a.hostname.endsWith('.' + d); }))
          fire('microsite_click_through', { destination: a.hostname, cta: a.getAttribute('data-cta') || '' });
      });
    });
    fillForms();
    // Lead success: prefer explicit call MaxxAttribution.fire('generate_lead',{lead_type})
    // after confirmed submit. Fallback: forms marked data-maxx-lead fire on submit
    // (mark ONLY forms whose submit = success, e.g. AJAX forms with validation).
    document.querySelectorAll('form[data-maxx-lead]').forEach(function (form) {
      form.addEventListener('submit', function () {
        fire('generate_lead', { lead_type: form.getAttribute('data-maxx-lead'), form_id: form.id || '' });
      });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
})();
