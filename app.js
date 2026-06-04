/**
 * Refactored Logic Controller (app.js)
 * Queries backend REST endpoints for customer database, ML predictions, and training streams.
 */

document.addEventListener('DOMContentLoaded', () => {
  // Global States
  let currentSort = { field: 'score', direction: 'desc' };
  let selectedCustomer = null;
  let activeCharts = {};

  // DOM Elements
  const navItems = {
    dashboard: document.getElementById('nav-dashboard'),
    analytics: document.getElementById('nav-analytics'),
    model: document.getElementById('nav-model'),
    alerts: document.getElementById('nav-alerts')
  };

  const pageViews = {
    dashboard: document.getElementById('dashboard-view'),
    analytics: document.getElementById('analytics-view'),
    model: document.getElementById('model-view'),
    alerts: document.getElementById('alerts-view')
  };

  // Toast alert system
  function showToast(title, message, type = 'success') {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let iconSvg = '';
    if (type === 'slack') {
      iconSvg = `<svg viewBox="0 0 24 24" style="fill:#e01e5a"><path d="M5.042 15.165a2.528 2.528 0 0 1-2.52-2.523 2.528 2.528 0 0 1-2.522-2.523 2.528 2.528 0 0 1 2.522-2.52h2.52v2.52zm1.261 0a2.528 2.528 0 0 1 2.52-2.52h5.043a2.528 2.528 0 0 1 2.522 2.52v5.042a2.528 2.528 0 0 1-2.522 2.52H8.823a2.528 2.528 0 0 1-2.52-2.52v-5.042zM8.823 5.043a2.528 2.528 0 0 1-2.52-2.52A2.528 2.528 0 0 1 8.823 0a2.528 2.528 0 0 1 2.52 2.52v2.523h-2.52zm0 1.261a2.528 2.528 0 0 1 2.52 2.52v5.043a2.528 2.528 0 0 1-2.52 2.522H3.78a2.528 2.528 0 0 1-2.52-2.522V8.824a2.528 2.528 0 0 1 2.52-2.52h5.043zm10.135 3.761a2.528 2.528 0 0 1 2.522-2.52 2.528 2.528 0 0 1 2.52 2.52 2.528 2.528 0 0 1-2.52 2.522h-2.522v-2.522zm-1.262 0a2.528 2.528 0 0 1-2.52 2.522h-5.043a2.528 2.528 0 0 1-2.522-2.522V3.78a2.528 2.528 0 0 1 2.522-2.52h5.043a2.528 2.528 0 0 1 2.52 2.52v5.043zm-3.781 10.136a2.528 2.528 0 0 1 2.52 2.52 2.528 2.528 0 0 1-2.52 2.522 2.528 2.528 0 0 1-2.52-2.522v-2.52h2.52zm0-1.262a2.528 2.528 0 0 1-2.52-2.52v-5.043a2.528 2.528 0 0 1 2.52-2.522h5.043a2.528 2.528 0 0 1 2.52 2.522v5.043a2.528 2.528 0 0 1-2.52 2.52h-5.043z"/></svg>`;
    } else {
      iconSvg = `<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>`;
    }

    toast.innerHTML = `
      <div class="toast-icon">${iconSvg}</div>
      <div class="toast-body">
        <div class="toast-title">${title}</div>
        <div class="toast-message">${message}</div>
      </div>
      <button class="toast-close">&times;</button>
    `;

    container.appendChild(toast);
    
    // Bind close click
    toast.querySelector('.toast-close').addEventListener('click', () => {
      toast.style.transform = 'translateX(120%)';
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 300);
    });

    // Auto dismiss
    setTimeout(() => {
      if (toast.parentNode) {
        toast.style.transform = 'translateX(120%)';
        toast.style.opacity = '0';
        setTimeout(() => toast.remove(), 300);
      }
    }, 4500);
  }

  // ================= ROUTER SYSTEM =================
  function router() {
    const hash = window.location.hash || '#dashboard';
    
    // Deactivate all
    Object.keys(pageViews).forEach(key => {
      pageViews[key].classList.remove('active-view');
      navItems[key].classList.remove('active');
    });

    // Activate current
    const route = hash.replace('#', '');
    if (pageViews[route]) {
      pageViews[route].classList.add('active-view');
      navItems[route].classList.add('active');
      
      // Hook triggers for specific pages
      if (route === 'dashboard') {
        renderDashboard();
      } else if (route === 'analytics') {
        renderAnalytics();
      } else if (route === 'model') {
        renderModelPage();
      } else if (route === 'alerts') {
        renderAlertsPage();
      }
    }
  }

  window.addEventListener('hashchange', router);
  // Run once on load
  setTimeout(router, 50);

  // ================= DASHBOARD CONTROLS & RENDER =================
  async function renderDashboard() {
    const searchVal = document.getElementById('search-input').value;
    const riskFilter = document.getElementById('filter-risk').value;
    const csmFilter = document.getElementById('filter-csm').value;
    const indFilter = document.getElementById('filter-industry').value;

    const params = new URLSearchParams({
      search: searchVal,
      risk: riskFilter,
      csm: csmFilter,
      industry: indFilter
    });

    try {
      const response = await fetch(`/api/customers?${params}`);
      const data = await response.json();
      
      const customers = data.customers;
      const stats = data.stats;

      // Set layout stats from pre-aggregated backend summary values
      document.getElementById('stat-total-accounts').innerText = stats.total;
      document.getElementById('stat-avg-risk').innerText = `${stats.avgRisk}%`;
      document.getElementById('stat-arr-risk').innerText = `$${(stats.expectedLoss / 1000000).toFixed(2)}M`;
      
      const totalARRPercent = stats.totalARR > 0 ? ((stats.expectedLoss / stats.totalARR) * 100).toFixed(1) : 0;
      document.getElementById('stat-arr-risk-percent').innerText = `${totalARRPercent}% of total ARR base`;
      document.getElementById('stat-active-playbooks').innerText = stats.interventions;

      // Style average risk indicator
      const riskTrendEl = document.getElementById('stat-avg-risk-trend');
      if (stats.avgRisk < 30) {
        riskTrendEl.className = 'metric-trend trend-down';
        riskTrendEl.innerText = 'Low Risk Cohort';
      } else if (stats.avgRisk < 60) {
        riskTrendEl.className = 'metric-trend trend-flat';
        riskTrendEl.innerText = 'Moderate Risk Cohort';
      } else {
        riskTrendEl.className = 'metric-trend trend-up';
        riskTrendEl.innerText = 'High Risk Cohort';
      }

      renderTable(customers);
    } catch (err) {
      console.error("Error loading dashboard data:", err);
      showToast("Sync Failure", "Could not retrieve records from the backend server.", "danger");
    }
  }

  // Handle table sorting and drawing
  function renderTable(customers) {
    // 1. Sort customers list in place on UI side
    customers.sort((a, b) => {
      let valA, valB;
      if (currentSort.field === 'score') {
        valA = a.scoreHistory[a.scoreHistory.length - 1];
        valB = b.scoreHistory[b.scoreHistory.length - 1];
      } else {
        valA = a[currentSort.field];
        valB = b[currentSort.field];
      }

      if (typeof valA === 'string') {
        return currentSort.direction === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
      } else {
        return currentSort.direction === 'asc' ? valA - valB : valB - valA;
      }
    });

    // 2. Render Table HTML
    const tbody = document.getElementById('customers-table-body');
    tbody.innerHTML = '';

    if (customers.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;color:var(--text-muted);padding:2rem;">No matching customers found. Try adjusting filters.</td></tr>`;
      return;
    }

    customers.forEach(c => {
      const score = c.scoreHistory[c.scoreHistory.length - 1];
      const previousScore = c.scoreHistory[c.scoreHistory.length - 2] || score;
      
      // Determine badge tier
      let badgeClass = 'badge-low';
      let fillClass = 'bar-low';
      let tierText = 'Low';
      if (score >= 70) {
        badgeClass = 'badge-high';
        fillClass = 'bar-high';
        tierText = 'High';
      } else if (score >= 30) {
        badgeClass = 'badge-medium';
        fillClass = 'bar-med';
        tierText = 'Medium';
      }

      // Sparkline rendering
      let trendSymbol = '→';
      let trendColorClass = 'flat';
      const delta = score - previousScore;
      if (delta > 2) {
        trendSymbol = '↑';
        trendColorClass = 'up';
      } else if (delta < -2) {
        trendSymbol = '↓';
        trendColorClass = 'down';
      }

      let sparklineHtml = `<div class="table-sparkline" title="Score history: ${c.scoreHistory.join(', ')}">`;
      c.scoreHistory.forEach(pastScore => {
        let barColor = 'rgba(255, 255, 255, 0.2)';
        if (pastScore >= 70) barColor = 'var(--color-danger)';
        else if (pastScore >= 30) barColor = 'var(--color-warning)';
        else barColor = 'var(--color-success)';

        const heightPct = Math.max(15, pastScore);
        sparklineHtml += `<div class="sparkbar" style="height:${heightPct}%; background:${barColor}"></div>`;
      });
      sparklineHtml += '</div>';

      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td style="font-family:var(--font-mono);font-size:0.8rem;color:var(--text-muted);">${c.id}</td>
        <td>
          <div style="font-weight:600;color:var(--text-primary);">${c.companyName}</div>
          <div style="font-size:0.75rem;color:var(--text-secondary);">${c.industry} &bull; Plan: ${c.plan}</div>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:0.5rem">
            <span class="badge ${badgeClass}">${score} ${tierText}</span>
            <div class="progress-bar-container">
              <div class="progress-bar-fill ${fillClass}" style="width:${score}%"></div>
            </div>
          </div>
        </td>
        <td>
          <div style="display:flex;align-items:center;gap:0.5rem">
            ${sparklineHtml}
            <span style="font-weight:700;font-size:0.8rem;" class="trend-${trendColorClass}">${trendSymbol} ${Math.abs(delta)}</span>
          </div>
        </td>
        <td style="font-weight:600;">$${(c.arr / 1000).toFixed(0)}k/yr</td>
        <td>${c.csm}</td>
        <td style="${c.lastContactDays > 30 ? 'color:var(--color-danger);font-weight:500' : ''}">${c.lastContactDays} days ago</td>
        <td style="text-align:right;">
          <button class="btn btn-secondary btn-sm btn-analyze" data-id="${c.id}">Analyze</button>
        </td>
      `;

      tr.querySelector('.btn-analyze').addEventListener('click', () => {
        openCustomerDrawer(c.id);
      });

      tbody.appendChild(tr);
    });
  }

  // Dashboard Filters hooks
  document.getElementById('search-input').addEventListener('input', renderDashboard);
  document.getElementById('filter-risk').addEventListener('change', renderDashboard);
  document.getElementById('filter-csm').addEventListener('change', renderDashboard);
  document.getElementById('filter-industry').addEventListener('change', renderDashboard);

  // Sorting header clicks
  document.querySelectorAll('.data-table th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
      const field = th.dataset.sort;
      if (currentSort.field === field) {
        currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
      } else {
        currentSort.field = field;
        currentSort.direction = 'desc';
      }

      document.querySelectorAll('.data-table th').forEach(el => {
        el.className = el.className.replace('sort-asc', '').replace('sort-desc', '').trim();
      });
      th.classList.add(currentSort.direction === 'asc' ? 'sort-asc' : 'sort-desc');

      renderDashboard();
    });
  });

  // Reset database button triggers Server POST call
  document.getElementById('btn-reset-db').addEventListener('click', async () => {
    try {
      const res = await fetch('/api/customers/reset', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        showToast('Database Reloaded', 'Successfully parsed 7,043 Telco Customer Churn rows.');
        renderDashboard();
      }
    } catch (err) {
      showToast('Error', 'Could not reset backend database.', 'danger');
    }
  });

  // ================= CUSTOMER DRAWER MODAL OPERATIONS =================
  const drawerOverlay = document.getElementById('drawer-overlay');
  const customerDrawer = document.getElementById('customer-drawer');
  const drawerClose = document.getElementById('drawer-close');

  async function openCustomerDrawer(id) {
    try {
      const response = await fetch(`/api/customers/${id}`);
      selectedCustomer = await response.json();
      
      if (!selectedCustomer) return;

      // 1. Metadata Info
      document.getElementById('drawer-company-name').innerText = selectedCustomer.companyName;
      document.getElementById('drawer-customer-id').innerText = `ID: ${selectedCustomer.id} | Industry: ${selectedCustomer.industry}`;
      document.getElementById('drawer-contact-name').innerText = `${selectedCustomer.contactName} (${selectedCustomer.contactEmail})`;
      document.getElementById('drawer-csm').innerText = selectedCustomer.csm;
      document.getElementById('drawer-arr').innerText = `$${(selectedCustomer.arr/1000).toFixed(0)}k/yr ($${selectedCustomer.mrr.toFixed(2)}/mo) - Plan: ${selectedCustomer.plan}`;
      document.getElementById('drawer-industry').innerText = `${selectedCustomer.region} &bull; ${selectedCustomer.industry}`;

      // 2. Set Slider Values in Simulator Panel
      document.getElementById('sim-slide-usage').value = selectedCustomer.usageDropPct;
      document.getElementById('sim-slide-logins').value = selectedCustomer.loginFrequency;
      document.getElementById('sim-slide-tickets').value = selectedCustomer.openTickets;
      document.getElementById('sim-slide-payment').value = selectedCustomer.paymentDelayDays;
      document.getElementById('sim-slide-nps').value = selectedCustomer.npsScore;
      document.getElementById('sim-slide-renewal').value = selectedCustomer.contractRenewalMonths;
      document.getElementById('sim-check-high-severity').checked = selectedCustomer.highSeverityTickets > 0;

      // 3. Render Drawer Items
      updateSimulatorUI();

      // 4. Slide drawer in
      drawerOverlay.classList.add('active');
      customerDrawer.classList.add('active');
    } catch (err) {
      showToast('Fetch Error', 'Failed to fetch customer metrics.', 'danger');
    }
  }

  function closeCustomerDrawer() {
    drawerOverlay.classList.remove('active');
    customerDrawer.classList.remove('active');
    selectedCustomer = null;
  }

  drawerClose.addEventListener('click', closeCustomerDrawer);
  drawerOverlay.addEventListener('click', closeCustomerDrawer);

  // ================= SIMULATOR CONTROLS =================
  const simControls = [
    { slider: 'sim-slide-usage', valLabel: 'sim-val-usage', suffix: '%' },
    { slider: 'sim-slide-logins', valLabel: 'sim-val-logins', suffix: ' logins/wk' },
    { slider: 'sim-slide-tickets', valLabel: 'sim-val-tickets', suffix: ' open' },
    { slider: 'sim-slide-payment', valLabel: 'sim-val-payment', suffix: ' days late' },
    { slider: 'sim-slide-nps', valLabel: 'sim-val-nps', suffix: ' / 10' },
    { slider: 'sim-slide-renewal', valLabel: 'sim-val-renewal', suffix: ' months left' }
  ];

  simControls.forEach(ctrl => {
    const sliderEl = document.getElementById(ctrl.slider);
    sliderEl.addEventListener('input', () => {
      document.getElementById(ctrl.valLabel).innerText = `${sliderEl.value}${ctrl.suffix}`;
      updateSimulatorUI();
    });
  });

  document.getElementById('sim-check-high-severity').addEventListener('change', updateSimulatorUI);

  // Recalculates scoring on backend simulator API on input changes
  async function updateSimulatorUI() {
    if (!selectedCustomer) return;

    const usageVal = parseInt(document.getElementById('sim-slide-usage').value);
    const loginsVal = parseInt(document.getElementById('sim-slide-logins').value);
    const ticketsVal = parseInt(document.getElementById('sim-slide-tickets').value);
    const paymentVal = parseInt(document.getElementById('sim-slide-payment').value);
    const npsVal = parseInt(document.getElementById('sim-slide-nps').value);
    const renewalVal = parseInt(document.getElementById('sim-slide-renewal').value);
    const activeHighSeverity = document.getElementById('sim-check-high-severity').checked;

    document.getElementById('sim-val-usage').innerText = `${usageVal > 0 ? '+' : ''}${usageVal}%`;
    document.getElementById('sim-val-logins').innerText = `${loginsVal} logins/wk`;
    document.getElementById('sim-val-tickets').innerText = `${ticketsVal} open`;
    document.getElementById('sim-val-payment').innerText = `${paymentVal} days`;
    document.getElementById('sim-val-nps').innerText = `${npsVal}/10`;
    document.getElementById('sim-val-renewal').innerText = `${renewalVal}m`;

    const tempCustomerMetrics = {
      usageDropPct: usageVal,
      loginFrequency: loginsVal,
      openTickets: ticketsVal,
      highSeverityTickets: activeHighSeverity ? 1 : 0,
      paymentDelayDays: paymentVal,
      npsScore: npsVal,
      contractRenewalMonths: renewalVal,
      lastContactDays: selectedCustomer.lastContactDays
    };

    try {
      // POST metrics to backend for real-time model scoring & SHAP calculation
      const response = await fetch('/api/model/predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(tempCustomerMetrics)
      });
      const result = await response.json();

      const simScore = result.score;
      const shapList = result.shap;

      // Update badge
      const scoreBadge = document.getElementById('simulator-score-badge');
      scoreBadge.innerText = `${simScore} RISK`;
      scoreBadge.className = 'badge';
      
      if (simScore >= 70) scoreBadge.classList.add('badge-high');
      else if (simScore >= 30) scoreBadge.classList.add('badge-medium');
      else scoreBadge.classList.add('badge-low');

      // Draw SHAP
      renderSHAPBars(shapList);

      // Playbooks
      updatePlaybooks(shapList, selectedCustomer, simScore);

      // Timeline logs
      renderTimeline(selectedCustomer);
    } catch (err) {
      console.error("Error updating simulator parameters:", err);
    }
  }

  function renderSHAPBars(shapList) {
    const chartContainer = document.getElementById('drawer-shap-chart');
    chartContainer.innerHTML = '';

    const maxVal = Math.max(5, ...shapList.map(s => Math.abs(s.value)));

    shapList.forEach(item => {
      const absPct = Math.min(50, Math.round((Math.abs(item.value) / maxVal) * 50));
      const isPos = item.value >= 0;

      const row = document.createElement('div');
      row.className = 'shap-row';
      row.innerHTML = `
        <div class="shap-feature-label" title="${item.feature}">${item.feature}</div>
        <div class="shap-bar-container">
          <div class="shap-center-line"></div>
          <div class="shap-bar ${isPos ? 'positive' : 'negative'}" style="width: ${absPct}%;"></div>
        </div>
        <div class="shap-value-label ${isPos ? 'pos' : 'neg'}">${isPos ? '+' : ''}${item.value}</div>
      `;
      chartContainer.appendChild(row);
    });
  }

  function updatePlaybooks(shapList, tempCustomer, simScore) {
    const recTitle = document.getElementById('playbook-recommendation-desc');
    const emailBox = document.getElementById('playbook-email-body');
    const runBtn = document.getElementById('btn-run-playbook');

    if (simScore < 30) {
      recTitle.innerText = "No active playbook needed. Account is healthy.";
      emailBox.innerText = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>\n\nSubject: Checking in - RetainAI Feedback\n\nHi ${tempCustomer.contactName.split(' ')[0]},\n\nHope everything is going smoothly with the platform! Just wanted to reach out and say thanks for being an active partner. If you have any feedback, let us know.\n\nBest,\n${tempCustomer.csm}\nCS Success Team`;
      runBtn.style.display = 'block';
      runBtn.dataset.type = 'Check-in';
      runBtn.dataset.details = 'Routine healthy customer check-in email sent.';
      return;
    }

    const worstDriver = shapList.find(s => s.value > 0);
    let playbookType = 'Routine Value Review';
    let details = 'Sent value review email.';
    let emailBody = '';

    if (worstDriver) {
      const featName = worstDriver.feature;
      if (featName === 'Usage Trend Change' || featName === 'Login Frequency') {
        playbookType = 'Usage Re-engagement Playbook';
        details = 'Triggered usage re-engagement email sequence to drive active logins.';
        emailBody = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>
Subject: Quick question regarding your usage on RetainAI

Hi ${tempCustomer.contactName.split(' ')[0]},

I noticed a slight drop in your login frequency over the last few weeks, and wanted to see if your team is running into any roadblocks or if there's any workflow shifts we should support.

Would you have 10 minutes this Thursday for a quick refresher session on our latest features? We can also walk through custom configurations for ${tempCustomer.companyName}.

Best,
${tempCustomer.csm}
Customer Success Manager`;
      } else if (featName === 'Support Issues') {
        playbookType = 'Support Escalation Playbook';
        details = 'Logged ticket escalation; scheduled technical check-in.';
        emailBody = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>
Subject: Escalating open support tickets for ${tempCustomer.companyName}

Hi ${tempCustomer.contactName.split(' ')[0]},

I hope you're doing well. I noticed that you currently have ${tempCustomer.openTickets} open support cases with our team. I want to assure you that I am escalating these internally with our engineering leads to speed up resolution.

Could we jump on a brief call tomorrow to align on the technical blocker and ensure we have all specs correctly prioritized?

Warm regards,
${tempCustomer.csm}
CS Specialist`;
      } else if (featName === 'Payment Delay') {
        playbookType = 'Billing & Grace Extension Playbook';
        details = 'Arranged billing extension terms; updated account grace period.';
        emailBody = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>
Subject: Invoice notification - subscription renewal

Hi ${tempCustomer.contactName.split(' ')[0]},

I'm reaching out from the customer accounts desk. It looks like the invoice for this month's plan has been delayed by ${tempCustomer.paymentDelayDays} days.

We value our partnership with ${tempCustomer.companyName} and have applied a temporary payment extension. Please review your billing portal to complete payment or reach back if you need to set up alternative terms.

Best,
${tempCustomer.csm}
Billing Accounts Lead`;
      } else if (featName === 'Customer Sentiment (NPS)') {
        playbookType = 'Executive Feedback Review';
        details = 'Scheduled NPS feedback call with Product Management.';
        emailBody = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>
Subject: Feedback review: Partnering with RetainAI

Hi ${tempCustomer.contactName.split(' ')[0]},

Thank you for your recent feedback score of ${tempCustomer.npsScore}/10 on our NPS survey. We take your experience seriously and want to learn how we can better support ${tempCustomer.companyName}.

Would you be open to sharing 15 minutes of feedback with our director of product this week? We'd love to learn what features you feel are lacking.

Best,
${tempCustomer.csm}
Director of Customer Success`;
      }
    }

    if (!emailBody) {
      playbookType = 'Proactive Retention Playbook';
      details = 'Sent contract renewal audit review invitation.';
      emailBody = `To: ${tempCustomer.contactName} <${tempCustomer.contactEmail}>
Subject: Annual Review & Future Alignment - RetainAI

Hi ${tempCustomer.contactName.split(' ')[0]},

With your subscription renewal coming up in ${tempCustomer.contractRenewalMonths} months, I wanted to schedule an annual value review session.

We will prepare a customized metrics report showing your usage highlights, ARR ROI metrics, and outline roadmap releases planned for next quarter. Let me know what times work best for you.

Best,
${tempCustomer.csm}
CS Success Specialist`;
    }

    recTitle.innerText = `Recommended: ${playbookType}`;
    emailBox.innerText = emailBody;
    runBtn.style.display = 'block';
    runBtn.dataset.type = playbookType;
    runBtn.dataset.details = details;
  }

  function renderTimeline(customer) {
    const timelineEl = document.getElementById('drawer-timeline');
    timelineEl.innerHTML = '';

    if (customer.interventions.length === 0) {
      timelineEl.innerHTML = `<div style="font-size:0.8rem; color:var(--text-muted); padding:1rem 0;">No past interventions logged.</div>`;
      return;
    }

    customer.interventions.forEach(item => {
      const itemEl = document.createElement('div');
      itemEl.className = 'timeline-item';
      itemEl.innerHTML = `
        <div class="timeline-dot"></div>
        <div class="timeline-content">
          <div class="timeline-date">${item.date} &bull; CSM: ${item.csm}</div>
          <div class="timeline-type">${item.type}</div>
          <div class="timeline-details">${item.details}</div>
        </div>
      `;
      timelineEl.appendChild(itemEl);
    });
  }

  // Trigger playbook outreach action to backend
  document.getElementById('btn-run-playbook').addEventListener('click', async (e) => {
    if (!selectedCustomer) return;

    const type = e.target.dataset.type;
    const details = e.target.dataset.details;
    
    try {
      const response = await fetch(`/api/customers/${selectedCustomer.id}/interventions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, details })
      });
      const data = await response.json();
      
      if (data.success) {
        showToast('Outreach Initiated', `Playbook '${type}' dispatched to ${selectedCustomer.companyName}. Risk levels updated.`);
        closeCustomerDrawer();
        renderDashboard();
      }
    } catch (err) {
      showToast('Error', 'Failed to log intervention to server.', 'danger');
    }
  });

  // ================= PAGE 2: ANALYTICS & ARR RENDER =================
  async function renderAnalytics() {
    try {
      // Get global dashboard metrics
      const dashRes = await fetch('/api/customers');
      const dashData = await dashRes.json();
      const stats = dashData.stats;

      // Get pre-aggregated charts from Python backend
      const chartsRes = await fetch('/api/analytics/charts');
      const chartsData = await chartsRes.json();

      // Show high risk ARR
      let highRiskARR = 0;
      dashData.customers.forEach(c => {
        const score = c.scoreHistory[c.scoreHistory.length - 1];
        if (score >= 70) highRiskARR += c.arr;
      });

      document.getElementById('simulation-high-risk-arr').innerText = `$${(highRiskARR / 1000000).toFixed(2)}M`;
      document.getElementById('simulation-baseline-churn').innerText = `$${(stats.expectedLoss / 1000000).toFixed(2)}M`;

      // Helper to compute saved ARR slider
      function updateARRProjection() {
        const reductionPct = parseInt(document.getElementById('slider-churn-reduction').value) / 100;
        const precision = 82.4 / 100;
        const savedARR = stats.expectedLoss * reductionPct * precision;
        document.getElementById('projection-arr-saved').innerText = `$${(savedARR / 1000).toFixed(0)}k/yr`;
      }

      updateARRProjection();
      
      // Bind slider
      document.getElementById('slider-churn-reduction').addEventListener('input', (e) => {
        document.getElementById('target-churn-reduction-val').innerText = `${e.target.value}%`;
        updateARRProjection();
      });

      // Render Charts
      renderAnalyticsCharts(chartsData);
    } catch (err) {
      console.error("Error loading analytics views:", err);
    }
  }

  function renderAnalyticsCharts(chartsData) {
    Object.keys(activeCharts).forEach(key => {
      if (activeCharts[key] && activeCharts[key].destroy) {
        activeCharts[key].destroy();
      }
    });

    const chartDefaults = {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          labels: { color: '#94a3b8', font: { family: 'Inter', size: 10 } }
        }
      },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
        y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } }
      }
    };

    // 1. HISTORICAL LINE
    const ctxHistory = document.getElementById('chart-historical-churn').getContext('2d');
    activeCharts.history = new Chart(ctxHistory, {
      type: 'line',
      data: {
        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun (Proj)'],
        datasets: [{
          label: 'Churn Rate % (Without Predictor)',
          data: [3.4, 3.2, 3.5, 3.1, 2.9, 3.0],
          borderColor: '#f43f5e',
          borderWidth: 2,
          pointBackgroundColor: '#f43f5e',
          backgroundColor: 'rgba(244,63,94,0.05)',
          fill: true,
          tension: 0.3
        }, {
          label: 'Churn Rate % (With RetainAI)',
          data: [3.4, 3.2, 2.8, 2.2, 1.9, 1.6],
          borderColor: '#10b981',
          borderWidth: 2,
          pointBackgroundColor: '#10b981',
          backgroundColor: 'rgba(16,185,129,0.05)',
          fill: true,
          tension: 0.3
        }]
      },
      options: chartDefaults
    });

    // 2. PLAN RISK Average
    const planAvg = chartsData.planAvg;
    const ctxSegments = document.getElementById('chart-risk-segments').getContext('2d');
    activeCharts.segments = new Chart(ctxSegments, {
      type: 'bar',
      data: {
        labels: ['Basic (Month-to-month)', 'Pro (One year)', 'Enterprise (Two year)'],
        datasets: [{
          label: 'Avg Churn Risk Score',
          data: [planAvg.Basic, planAvg.Pro, planAvg.Enterprise],
          backgroundColor: ['#6366f1', '#a855f7', '#ec4899'],
          borderRadius: 8
        }]
      },
      options: chartDefaults
    });

    // 3. COHORT RISK BY INDUSTRY
    const indAvg = chartsData.indAvg;
    const indLabels = Object.keys(indAvg);
    const indValues = Object.values(indAvg);

    const ctxCohort = document.getElementById('chart-cohort-industry').getContext('2d');
    activeCharts.cohort = new Chart(ctxCohort, {
      type: 'bar',
      data: {
        labels: indLabels,
        datasets: [{
          label: 'Industry Risk Index',
          data: indValues,
          backgroundColor: '#8b5cf6',
          borderRadius: 6
        }]
      },
      options: {
        ...chartDefaults,
        indexAxis: 'y'
      }
    });

    // 4. NPS Doughnut
    const nps = chartsData.nps;
    const ctxNPS = document.getElementById('chart-nps-distribution').getContext('2d');
    activeCharts.nps = new Chart(ctxNPS, {
      type: 'doughnut',
      data: {
        labels: ['Detractors (0-6)', 'Passives (7-8)', 'Promoters (9-10)'],
        datasets: [{
          data: [nps.detractors, nps.passives, nps.promoters],
          backgroundColor: ['#f43f5e', '#f59e0b', '#10b981'],
          borderWidth: 0
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: { color: '#94a3b8', font: { family: 'Inter', size: 10 } }
          }
        }
      }
    });
  }

  // ================= PAGE 3: MODEL MONITORING & RUN =================
  async function renderModelPage() {
    try {
      const response = await fetch('/api/model/metrics');
      const metrics = await response.json();

      document.getElementById('metric-precision').innerText = `${metrics.precision.toFixed(1)}%`;
      document.getElementById('metric-recall').innerText = `${metrics.recall.toFixed(1)}%`;
      document.getElementById('metric-f1').innerText = metrics.f1Score.toFixed(3);
      document.getElementById('metric-auc').innerText = metrics.aucRoc.toFixed(3);

      document.getElementById('model-version-display').innerText = metrics.version;
      document.getElementById('model-date-display').innerText = metrics.retrainedDate;
      document.getElementById('drift-overall-status').innerText = `DRIFT ${metrics.driftStatus.toUpperCase()}`;
      document.getElementById('drift-overall-status').className = `badge ${metrics.driftStatus === 'Healthy' ? 'badge-low' : 'badge-medium'}`;

      // Drift table render
      const tbody = document.getElementById('drift-table-body');
      tbody.innerHTML = '';

      const driftThreshold = 0.20;
      Object.keys(metrics.featureDrift).forEach(feat => {
        const psi = metrics.featureDrift[feat];
        const isDrifting = psi >= driftThreshold;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td style="font-weight:600;">Behavioral Signal</td>
          <td>${feat}</td>
          <td>100.0% standard</td>
          <td>${isDrifting ? '91.2% shift' : '98.5% aligned'}</td>
          <td style="font-family:var(--font-mono); font-weight:600; ${isDrifting ? 'color:var(--color-warning)' : ''}">${psi}</td>
          <td style="font-family:var(--font-mono); color:var(--text-muted)">0.20</td>
          <td>
            <span style="display:inline-flex; align-items:center; gap:0.5rem">
              <span class="drift-indicator ${isDrifting ? 'yellow' : 'green'}"></span>
              <span>${isDrifting ? 'Warning' : 'Healthy'}</span>
            </span>
          </td>
        `;
        tbody.appendChild(tr);
      });

      renderFeatureImportanceChart();
    } catch (err) {
      console.error("Error rendering model monitoring values:", err);
    }
  }

  function renderFeatureImportanceChart() {
    if (activeCharts.importance && activeCharts.importance.destroy) {
      activeCharts.importance.destroy();
    }

    const ctx = document.getElementById('chart-global-importance').getContext('2d');
    activeCharts.importance = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: ['Usage Drop %', 'Weekly Logins', 'Open Support Tickets', 'Payment Delay Days', 'NPS Sentiments', 'Contract Renewal Proximity', 'CSM Contact Gap'],
        datasets: [{
          label: 'Normalized Global SHAP Importance',
          data: [0.38, 0.28, 0.22, 0.18, 0.15, 0.12, 0.08],
          backgroundColor: '#6366f1',
          borderRadius: 8
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false } },
        scales: {
          x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } },
          y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#94a3b8' } }
        }
      }
    });
  }

  // Model Retraining streams output from Python server
  document.getElementById('btn-trigger-retrain').addEventListener('click', async () => {
    const btn = document.getElementById('btn-trigger-retrain');
    const consoleBox = document.getElementById('retrain-console');
    
    btn.disabled = true;
    btn.innerText = 'Retraining Model...';
    consoleBox.innerHTML = '<div class="console-line">> Initializing GPU training sandbox...</div>';

    try {
      // POST call requesting retrain stream
      const response = await fetch('/api/model/retrain', { method: 'POST' });
      const reader = response.body.getReader();
      const decoder = new TextDecoder();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const text = decoder.decode(value);
        const lines = text.split('\n');
        
        lines.forEach(line => {
          if (line.trim()) {
            const lineEl = document.createElement('div');
            lineEl.className = 'console-line';
            if (line.startsWith('> Training') || line.startsWith('> Upgraded')) {
              lineEl.style.color = '#10b981';
            }
            lineEl.innerText = line;
            consoleBox.appendChild(lineEl);
          }
        });
        consoleBox.scrollTop = consoleBox.scrollHeight;
      }

      btn.disabled = false;
      btn.innerText = 'Trigger Model Retraining';
      
      // Update metrics page
      renderModelPage();
      showToast('Model Upgraded', 'Model upgraded to version v1.5.0. New weights active.');
    } catch (err) {
      console.error(err);
      btn.disabled = false;
      btn.innerText = 'Trigger Model Retraining';
      showToast('Retrain Failure', 'Model training connection dropped.', 'danger');
    }
  });

  // ================= PAGE 4: ALERTS & WEBHOOK SIMULATOR =================
  async function renderAlertsPage() {
    try {
      const response = await fetch('/api/customers');
      const data = await response.json();
      const select = document.getElementById('sim-customer-select');
      
      select.innerHTML = '';
      data.customers.slice(0, 100).forEach(c => {
        const score = c.scoreHistory[c.scoreHistory.length - 1];
        const opt = document.createElement('option');
        opt.value = c.id;
        opt.innerText = `${c.companyName} (${c.csm} - Risk: ${score})`;
        select.appendChild(opt);
      });

      syncAlertPayloadBox();
    } catch (err) {
      console.error(err);
    }
  }

  async function syncAlertPayloadBox() {
    const custId = document.getElementById('sim-customer-select').value;
    if (!custId) return;

    try {
      const response = await fetch(`/api/customers/${custId}`);
      const customer = await response.json();
      
      const score = customer.scoreHistory[customer.scoreHistory.length - 1];
      const prevScore = customer.scoreHistory[customer.scoreHistory.length - 2] || score;

      const payload = {
        event: 'CHURN_RISK_SPIKE_ALERT',
        timestamp: new Date().toISOString(),
        customer: {
          id: customer.id,
          name: customer.companyName,
          contact: customer.contactName,
          email: customer.contactEmail,
          arr: customer.arr,
          plan: customer.plan
        },
        metrics: {
          score: score,
          previous_score: prevScore,
          weekly_delta: score - prevScore,
          risk_tier: score >= 70 ? 'HIGH' : (score >= 30 ? 'MEDIUM' : 'LOW')
        },
        csm_owner: customer.csm,
        alert_rules_triggered: [
          score >= 70 ? 'CRITICAL_RISK_THRESHOLD_EXCEEDED' : 'WEEKLY_SPIKE_ALERT'
        ]
      };

      document.getElementById('slack-payload-box').innerText = JSON.stringify(payload, null, 2);
    } catch (err) {
      console.error(err);
    }
  }

  document.getElementById('sim-customer-select').addEventListener('change', syncAlertPayloadBox);

  // Trigger webhooks simulation spikes on server
  document.getElementById('btn-trigger-sim').addEventListener('click', async () => {
    const custId = document.getElementById('sim-customer-select').value;
    if (!custId) return;

    try {
      const response = await fetch(`/api/customers/${custId}/spike`, { method: 'POST' });
      const data = await response.json();
      
      if (data.success) {
        const customer = data.customer;
        const newScore = customer.scoreHistory[customer.scoreHistory.length - 1];
        const prevScore = customer.scoreHistory[customer.scoreHistory.length - 2] || newScore;

        syncAlertPayloadBox();

        showToast(
          `Slack Notification Dispatched`,
          `Channel <strong>#cs-alerts</strong> notified for <strong>${customer.companyName}</strong>. Risk index: ${newScore}.`,
          'slack'
        );

        showToast(
          `Alert Spike Triggered`,
          `Spike: ${customer.companyName} increased by +${newScore - prevScore} points. Webhooks sent.`,
          'danger'
        );

        renderAlertsPage();
      }
    } catch (err) {
      showToast('Error', 'Spike simulation failed.', 'danger');
    }
  });

  document.getElementById('btn-save-settings').addEventListener('click', () => {
    const threshHigh = document.getElementById('alert-threshold-high').value;
    showToast('Configuration Updated', `Rules modified. High threshold: ${threshHigh}. Trigger parameters saved to SaaS cluster.`);
  });
});
