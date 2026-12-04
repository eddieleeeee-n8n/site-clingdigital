/*
 * Cling Digital — homepage qualification quiz.
 *
 * Submits to VBOUT with the same hidden-iframe pattern the growth calculators
 * use (one POST, all fields at once), so it needs no Grav plugin, no SMTP and no
 * backend. Then fires the Meta Lead event through lead-tracking.js, which
 * deduplicates browser Pixel + server CAPI on a shared event_id.
 *
 * ------------------------------------------------------------------ SETUP
 * VBOUT_CONFIG below holds the form id and the per-field numeric ids. These
 * were taken from the field markup in the form preview: the numeric part of
 * each field's id/name attribute (e.g. id="custom-1207029" -> 1207029).
 *
 * A field id of '' is simply omitted from the POST.
 *
 * ROUTING BY TIMING: `timeline` is mapped, so a VBOUT automation can branch on
 * the contact's timeline value — asap to a call task, the other two into a
 * nurture path.
 *
 * REFERRALS: VBOUT's "Auto tag when a contact joins the list?" tags EVERY
 * contact the form creates, so it cannot tag only the referrers. Branch on
 * `referrer` in the same automation to apply a `referrer` tag instead.
 */
(function () {
  'use strict';

  var VBOUT_CONFIG = {
    // 197302 = the "Website Quiz Leads" list/form. Kept separate from the
    // calculator form (196681) so quiz leads are distinguishable by list.
    formId: '197302',
    endpoint: 'https://www.vbt.io/embedcode/submit/{id}/?_format=page',
    iframeName: 'vbtSubmitFrameQuiz',
    // Field names must match VBOUT's: first name / last name / email / phone are
    // the premade fields; the rest are the custom fields created for the quiz.
    fieldIds: {
      first_name: '419909',
      last_name: '419910',
      email: '419911',
      phone: '419912',
      service: '1207027',
      area: '1207028',
      timeline: '1207029',
      budget: '1207030',
      referrer: '1207031'
    }
  };

  var form = document.getElementById('lqForm');
  if (!form) { return; }

  var steps = Array.prototype.slice.call(form.querySelectorAll('[data-lq-step]'));
  var progress = form.querySelector('[data-lq-progress]');
  var counter = form.querySelector('[data-lq-count]');
  var done = document.querySelector('[data-lq-done]');
  var total = steps.length;
  var current = 0;

  // Progressive enhancement: CSS only collapses steps once this class is set,
  // so a no-JS visitor still sees every question.
  form.classList.add('lq-js');

  function show(index) {
    current = Math.max(0, Math.min(total - 1, index));
    steps.forEach(function (step, i) {
      step.classList.toggle('is-current', i === current);
    });
    if (progress) { progress.style.width = (((current + 1) / total) * 100).toFixed(1) + '%'; }
    if (counter) { counter.textContent = 'Question ' + (current + 1) + ' of ' + total; }
    var first = steps[current].querySelector('input, button');
    if (first && current > 0) { first.focus({ preventScroll: true }); }
  }

  function stepIsValid(step) {
    var fields = Array.prototype.slice.call(step.querySelectorAll('input'));
    for (var i = 0; i < fields.length; i++) {
      if (!fields[i].checkValidity()) {
        fields[i].reportValidity();
        return false;
      }
    }
    return true;
  }

  function valueOf(name) {
    var el = form.querySelector('[name="' + name + '"]');
    if (!el) { return ''; }
    if (el.type === 'checkbox') { return el.checked ? '1' : ''; }
    if (el.type === 'radio') {
      var checked = form.querySelector('[name="' + name + '"]:checked');
      return checked ? checked.value : '';
    }
    return el.value.trim();
  }

  /* --------------------------------------------------- VBOUT submission */

  function submitToVbout(values) {
    var endpoint = VBOUT_CONFIG.endpoint.replace('{id}', VBOUT_CONFIG.formId);
    var post = document.createElement('form');
    post.action = endpoint;
    post.method = 'POST';
    post.target = VBOUT_CONFIG.iframeName;
    post.enctype = 'multipart/form-data';

    Object.keys(VBOUT_CONFIG.fieldIds).forEach(function (key) {
      var fieldId = VBOUT_CONFIG.fieldIds[key];
      if (!fieldId) { return; }                 // unmapped -> omit, do not send empty
      var value = values[key];
      if (value === undefined || value === '') { return; }
      var input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'vbout_EmbedForm[field][' + fieldId + ']';
      input.value = value;
      post.appendChild(input);
    });

    document.body.appendChild(post);
    post.submit();
    setTimeout(function () { post.remove(); }, 3000);
  }

  /* ------------------------------------------------------------- events */

  form.addEventListener('click', function (e) {
    var next = e.target.closest('[data-lq-next]');
    var back = e.target.closest('[data-lq-back]');
    if (next) {
      if (stepIsValid(steps[current])) { show(current + 1); }
      return;
    }
    if (back) { show(current - 1); }
  });

  // Enter advances rather than submitting a half-finished quiz.
  form.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.type === 'checkbox') { return; }
    if (e.target.closest('[data-lq-step]') === steps[total - 1]) { return; }
    e.preventDefault();
    if (stepIsValid(steps[current])) { show(current + 1); }
  });

  var fired = false;

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (fired) { return; }
    if (!stepIsValid(steps[total - 1])) { return; }
    fired = true;

    var button = form.querySelector('[data-lq-submit]');
    if (button) { button.disabled = true; button.textContent = 'Sending…'; }

    var values = {
      first_name: valueOf('first_name'),
      last_name: valueOf('last_name'),
      email: valueOf('email'),
      phone: valueOf('phone'),
      service: valueOf('service'),
      area: valueOf('area'),
      timeline: valueOf('timeline'),
      budget: valueOf('budget')
    };

    submitToVbout(values);

    // Keep the dataLayer contract the calculators already use, so a future GTM
    // container sees homepage leads in the same shape.
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({
      event: 'calc_lead_captured',
      page_type: 'homepage_quiz',
      niche: 'quiz',
      timeline: values.timeline
    });

    // Meta Lead — browser Pixel + server CAPI, deduped on a shared event_id.
    if (typeof window.clingTrackLead === 'function') {
      window.clingTrackLead({
        leadType: 'homepage_quiz_' + (values.timeline || 'unknown'),
        firstName: values.first_name,
        lastName: values.last_name,
        email: values.email,
        phone: values.phone
      });
    }

    form.hidden = true;
    if (done) { done.hidden = false; }
    if (done) { done.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
  });

  show(0);
})();
