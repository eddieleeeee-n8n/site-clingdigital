/*
 * Cling Digital — lead tracking.
 *
 * Fires the browser Meta Pixel Lead event and the server-side Conversions API
 * Lead event with the SAME event_id, so Meta deduplicates them into one event
 * rather than counting the lead twice. Mirrors the reference implementation in
 * the Cling Digital `Server Side Tracking` project.
 *
 * Configuration comes from this script tag's data-lead-config attribute, which
 * the theme writes from user/config/themes/cling.yaml. With no dataset id
 * configured this module returns immediately — no Pixel, no network calls.
 *
 * Exposes window.clingTrackLead({...}), called once per calculator page at the
 * point the gate is unlocked.
 */
(function () {
  'use strict';

  var el = document.currentScript;
  var cfg = {};
  try {
    cfg = JSON.parse((el && el.getAttribute('data-lead-config')) || '{}');
  } catch (err) {
    cfg = {};
  }

  if (!cfg.datasetId) { return; }   // measurement switched off — stop here

  /* ------------------------------------------------------------- helpers */

  function uuidv4() {
    if (window.crypto && window.crypto.randomUUID) { return window.crypto.randomUUID(); }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
    });
  }

  function getCookie(name) {
    var match = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return match ? decodeURIComponent(match[2]) : undefined;
  }

  /* --------------------------------------------------------------- Pixel */

  if (!window.fbq) {
    !function (f, b, e, v, n, t, s) {
      if (f.fbq) return;
      n = f.fbq = function () {
        n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
      };
      if (!f._fbq) f._fbq = n;
      n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = [];
      t = b.createElement(e); t.async = !0; t.src = v;
      s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s);
    }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    window.fbq('init', cfg.datasetId);
    window.fbq('track', 'PageView');
  }

  /* ---------------------------------------------------------- lead event */

  // One unlock must produce exactly one Lead event. A double-click on the
  // unlock button — or a future second call site — would otherwise inflate the
  // count and make Meta optimise toward the wrong people.
  var fired = false;

  window.clingTrackLead = function clingTrackLead(detail) {
    detail = detail || {};
    if (fired) { return; }
    fired = true;

    var eventId = uuidv4();
    var leadType = detail.leadType || 'calc_gate';

    // Value lets Meta optimise toward higher-value leads rather than just more
    // of them. Passed only when the page computed a real number.
    var custom = { lead_type: leadType };
    if (typeof detail.value === 'number' && isFinite(detail.value) && detail.value > 0) {
      custom.value = detail.value;
      custom.currency = 'CAD';
    }

    // Browser copy — fires immediately, works even if the server call fails.
    if (typeof window.fbq === 'function') {
      window.fbq('track', 'Lead', custom, { eventID: eventId });
    }

    // Server copy — same event_id, carrying fbp/fbc plus the identifiers, so an
    // ad-blocker or Safari ITP dropping the browser signal does not lose the
    // conversion. Sending more identifiers is what lifts Event Match Quality.
    if (!cfg.endpoint) { return; }
    var payload = {
      eventId: eventId,
      eventSourceUrl: window.location.href,
      leadType: leadType,
      email: detail.email,
      phone: detail.phone,
      firstName: detail.firstName,
      lastName: detail.lastName,
      fbp: getCookie('_fbp'),
      fbc: getCookie('_fbc')
    };
    try {
      fetch(cfg.endpoint, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-webhook-secret': cfg.secret || ''
        },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(function (err) {
        console.error('[cling] lead CAPI dispatch failed', err);
      });
    } catch (err) {
      console.error('[cling] lead CAPI dispatch failed', err);
    }
  };
})();
