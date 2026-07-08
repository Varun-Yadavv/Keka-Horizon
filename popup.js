document.addEventListener('DOMContentLoaded', () => {
  const statusHint = document.getElementById('status-hint');
  const logsContainer = document.getElementById('logs-container');
  const totalTimeEl = document.getElementById('total-time');
  const workStateEl = document.getElementById('work-state');
  const progressBar = document.getElementById('progress-bar');
  const percentTarget = document.getElementById('percent-target');
  const dayNameEl = document.getElementById('day-name');
  const fullDateEl = document.getElementById('full-date');
  const liveDot = document.getElementById('live-dot');

  // Dynamic UI elements
  const loggedTimeText = document.getElementById('logged-time-text');
  const shiftGoalText = document.getElementById('shift-goal-text');
  const adjustmentBadgeContainer = document.getElementById('adjustment-badge-container');
  const adjustmentBadgeText = document.getElementById('adjustment-badge-text');
  const estimatedOutTimeEl = document.getElementById('estimated-out-time');
  const earlyLeaveInput = document.getElementById('early-leave-input');

  // Theme Switching Engine
  const themePills = document.querySelectorAll('.theme-pill');
  
  function applyTheme(themeName) {
    // Clear and set the theme class on body
    document.body.className = '';
    document.body.classList.add(`theme-${themeName}`);
    
    // Set active style on the selected pill button
    themePills.forEach(pill => {
      if (pill.getAttribute('data-theme') === themeName) {
        pill.classList.add('active');
      } else {
        pill.classList.remove('active');
      }
    });
  }

  // Load and apply the saved theme from chrome.storage.local
  chrome.storage.local.get('kekaTheme', (res) => {
    const savedTheme = res.kekaTheme || 'midnight';
    applyTheme(savedTheme);
  });

  // Attach click event listeners for the theme selection pills
  themePills.forEach(pill => {
    pill.addEventListener('click', () => {
      const selectedTheme = pill.getAttribute('data-theme');
      applyTheme(selectedTheme);
      chrome.storage.local.set({ kekaTheme: selectedTheme });
    });
  });

  // Set Today's Label
  const now = new Date();
  dayNameEl.textContent = now.toLocaleDateString('en-US', { weekday: 'long' });
  fullDateEl.textContent = now.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  function renderLogs(logs) {
    if (!logs || logs.length === 0) {
      logsContainer.innerHTML = `<div style="text-align:center; padding: 20px 0; color:#94a3b8; font-size:12px;">No logs recorded for today.</div>`;
      return;
    }

    let logsHtml = '';
    logs.forEach(log => {
      const isIn = log.type === 'IN';
      const colorDot = isIn ? 'in-dot' : 'out-dot';
      logsHtml += `
        <div class="log-row">
          <div class="log-indicator">
            <div class="log-indicator-dot ${colorDot}"></div>
          </div>
          <div class="log-info">
            <span class="log-type">${isIn ? 'Clocked In' : 'Clocked Out'}</span>
            <span class="log-time">${log.time} • ${log.location || 'Office'}</span>
          </div>
          <span class="log-dur">${log.notes || ''}</span>
        </div>
      `;
    });
    logsContainer.innerHTML = logsHtml;
  }

  function dateAppliesToday(reqDateStr) {
    if (!reqDateStr) return true; // If no date specified, assume today
    const str = reqDateStr.toLowerCase();
    if (str.includes('today')) return true;

    const today = new Date();
    const day = today.getDate(); // e.g. 22
    const monthShort = today.toLocaleDateString('en-US', { month: 'short' }).toLowerCase(); // e.g. "may"
    const monthLong = today.toLocaleDateString('en-US', { month: 'long' }).toLowerCase(); // e.g. "may"
    
    // Check if BOTH the day number and the month are in the string
    const dayRegex = new RegExp('\\b' + day + '\\b');
    const hasDay = dayRegex.test(str);
    const hasMonth = str.includes(monthShort) || str.includes(monthLong);

    if (hasDay && hasMonth) {
      return true;
    }

    // Fall back to standard parsing
    try {
      const d = new Date(reqDateStr);
      if (!isNaN(d.getTime())) {
        d.setHours(0,0,0,0);
        const todayD = new Date();
        todayD.setHours(0,0,0,0);
        return d.getTime() === todayD.getTime();
      }
    } catch(e) {}

    return false;
  }

  function calculateTimes(logs, requests = [], manualDeduction = 0.0) {
    // Time parsing helper
    function parseTimeToDate(timeStr) {
      const m = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
      if (!m) return null;
      let h = parseInt(m[1]);
      const mins = parseInt(m[2]);
      const secs = m[3] ? parseInt(m[3]) : 0;
      const ampm = m[4] ? m[4].toUpperCase() : '';
      if (ampm === 'PM' && h !== 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;

      const d = new Date();
      d.setHours(h, mins, secs, 0);
      return d;
    }

    const hasLogs = logs && logs.length > 0;

    // Sort logs chronologically by their wall-clock time
    const sorted = [...(logs || [])].sort((a, b) => {
      const dA = parseTimeToDate(a.time);
      const dB = parseTimeToDate(b.time);
      if (!dA || !dB) return 0;
      return dA.getTime() - dB.getTime();
    });

    const activeIsIn = sorted.length > 0 ? sorted[sorted.length - 1].type === 'IN' : false;

    workStateEl.textContent = activeIsIn ? 'ACTIVE NOW' : 'OUT';
    workStateEl.style.color = activeIsIn ? 'var(--success-color)' : 'var(--danger-color)';
    liveDot.className = activeIsIn ? 'badge-dot' : 'badge-dot inactive';

    // Parse and count total up to now
    let totalSecs = 0;
    let lastIn = null;

    sorted.forEach(log => {
      const logD = parseTimeToDate(log.time);
      if (!logD) return;

      if (log.type === 'IN') {
        lastIn = logD;
      } else if (log.type === 'OUT' && lastIn) {
        totalSecs += (logD.getTime() - lastIn.getTime()) / 1000;
        lastIn = null;
      }
    });

    if (lastIn) {
      const liveDiff = Math.max(0, (new Date().getTime() - lastIn.getTime()) / 1000);
      totalSecs += liveDiff;
    }

    // Parse leaves/requests to determine deductions for TODAY
    let leaveHours = 0;
    let adjustmentMsg = '';

    requests.forEach(req => {
      const reqDateStr = String(req.date || '');
      const appliesToday = dateAppliesToday(reqDateStr);

      if (appliesToday && req.status !== 'Rejected' && req.status !== 'Cancelled') {
        const durHours = (req.duration || 0) * 8.0;
        if (durHours > leaveHours) {
          leaveHours = durHours;
          adjustmentMsg = `${req.leaveType || 'Leave'} Applied (-${durHours.toFixed(1)} hrs)`;
        }
      }
    });

    // Base Target for shift is 8.0 hours
    const baseTargetHours = 8.0;
    const totalDeductionHours = leaveHours + manualDeduction;
    const targetHours = Math.max(0, baseTargetHours - totalDeductionHours);
    const targetSecs = targetHours * 3600;

    // Display adjustment banner if leave or manual adjustment detected
    if (totalDeductionHours > 0) {
      adjustmentBadgeContainer.style.display = 'flex';
      
      let msg = '';
      if (leaveHours > 0 && manualDeduction > 0) {
        msg = `${adjustmentMsg} & Early Leave (-${manualDeduction.toFixed(1)} hrs)`;
      } else if (leaveHours > 0) {
        msg = adjustmentMsg;
      } else {
        msg = `Early Leave Applied (-${manualDeduction.toFixed(1)} hrs)`;
      }

      adjustmentBadgeText.textContent = msg;
      shiftGoalText.textContent = `Goal: ${targetHours.toFixed(1)}h`;
    } else {
      adjustmentBadgeContainer.style.display = 'none';
      shiftGoalText.textContent = 'Goal: 8h';
    }

    // Format & display Total Logged Time in the footer
    const loggedHours = Math.floor(totalSecs / 3600);
    const loggedMins = Math.floor((totalSecs % 3600) / 60);
    const loggedSecs = Math.floor(totalSecs % 60);
    const loggedTimeStr = `${loggedHours.toString().padStart(2, '0')}:${loggedMins.toString().padStart(2, '0')}:${loggedSecs.toString().padStart(2, '0')}`;
    if (loggedTimeText) {
      loggedTimeText.textContent = `Logged: ${loggedTimeStr}`;
    }

    // Calculate remaining or overtime for the big central display
    if (targetSecs === 0) {
      totalTimeEl.innerHTML = '00:00:00<span>left</span>';
      totalTimeEl.style.color = 'var(--card-text)';
    } else if (totalSecs < targetSecs) {
      const remainingSecs = targetSecs - totalSecs;
      const remHours = Math.floor(remainingSecs / 3600);
      const remMins = Math.floor((remainingSecs % 3600) / 60);
      const remSecs = Math.floor(remainingSecs % 60);
      totalTimeEl.innerHTML = `${remHours.toString().padStart(2, '0')}:${remMins.toString().padStart(2, '0')}:${remSecs.toString().padStart(2, '0')}<span>left</span>`;
      totalTimeEl.style.color = 'var(--card-text)'; // standard clean white
    } else {
      const overtimeSecs = totalSecs - targetSecs;
      const otHours = Math.floor(overtimeSecs / 3600);
      const otMins = Math.floor((overtimeSecs % 3600) / 60);
      const otSecs = Math.floor(overtimeSecs % 60);
      totalTimeEl.innerHTML = `+${otHours.toString().padStart(2, '0')}:${otMins.toString().padStart(2, '0')}:${otSecs.toString().padStart(2, '0')}<span>ot</span>`;
      totalTimeEl.style.color = 'var(--success-color)'; // energetic green for achieved!
    }

    const pct = targetSecs > 0 ? Math.min(100, Math.round((totalSecs / targetSecs) * 100)) : 100;
    progressBar.style.width = `${pct}%`;
    percentTarget.textContent = `${pct}%`;

    // Calculate and display Estimated Out Time
    if (targetSecs === 0) {
      estimatedOutTimeEl.textContent = 'Completed!';
      estimatedOutTimeEl.style.color = 'var(--success-color)';
    } else if (totalSecs >= targetSecs) {
      estimatedOutTimeEl.textContent = 'Completed!';
      estimatedOutTimeEl.style.color = 'var(--success-color)';
    } else {
      const remainingSecs = targetSecs - totalSecs;
      const estOutD = new Date(new Date().getTime() + remainingSecs * 1000);
      
      let outHours = estOutD.getHours();
      const outMins = estOutD.getMinutes();
      const outSecs = estOutD.getSeconds();
      const ampm = outHours >= 12 ? 'PM' : 'AM';
      outHours = outHours % 12;
      outHours = outHours ? outHours : 12; // 0 should be 12
      
      const outTimeStr = `${outHours.toString().padStart(2, '0')}:${outMins.toString().padStart(2, '0')}:${outSecs.toString().padStart(2, '0')} ${ampm}`;
      
      if (activeIsIn) {
        estimatedOutTimeEl.textContent = outTimeStr;
        estimatedOutTimeEl.style.color = 'var(--card-footer-active)'; // active brand highlight
      } else if (hasLogs) {
        estimatedOutTimeEl.textContent = `${outTimeStr}*`;
        estimatedOutTimeEl.style.color = 'var(--card-title-color)'; // muted card-level color
        estimatedOutTimeEl.title = 'Assuming immediate Clock In';
      } else {
        estimatedOutTimeEl.textContent = '--:--';
        estimatedOutTimeEl.style.color = 'var(--card-title-color)';
      }
    }
  }

  function loadAndCalculate() {
    chrome.storage.local.get(['kekaLogs', 'kekaLogsDate', 'kekaRequests', 'requestsDate', 'manualDeduction', 'manualDeductionDate'], (result) => {
      const todayStr = new Date().toISOString().split('T')[0];

      // Ignore logs that were saved on a different calendar date
      const logsDate = result.kekaLogsDate || '';
      const logs = (logsDate === todayStr) ? (result.kekaLogs || []) : [];

      const requestsDate = result.requestsDate || '';
      const requests = (requestsDate === todayStr) ? (result.kekaRequests || []) : [];

      // Reset leave-early deduction if it was set on a previous day
      const deductionDate = result.manualDeductionDate || '';
      const manualDeduction = (deductionDate === todayStr) ? (parseFloat(result.manualDeduction) || 0.0) : 0.0;

      // Don't overwrite the field while the user is actively typing in it
      if (document.activeElement !== earlyLeaveInput) {
        earlyLeaveInput.value = manualDeduction.toFixed(1);
      }

      renderLogs(logs);
      calculateTimes(logs, requests, manualDeduction);
    });
  }

  function syncKekaData() {
    statusHint.style.display = 'block';
    statusHint.style.backgroundColor = '#eff6ff';
    statusHint.style.borderColor = '#dbeafe';
    statusHint.style.color = '#64748b';
    statusHint.textContent = 'Syncing Keka live data...';

    chrome.tabs.query({ active: true, currentWindow: true }, (activeTabs) => {
      let targetTab = null;
      if (activeTabs.length > 0 && activeTabs[0].url && activeTabs[0].url.includes('keka.com')) {
        targetTab = activeTabs[0];
      }

      if (targetTab) {
        executeScraperOnTab(targetTab);
      } else {
        // Fallback: search for any open Keka tab
        chrome.tabs.query({ url: "https://*.keka.com/*" }, (tabs) => {
          if (tabs && tabs.length > 0) {
            executeScraperOnTab(tabs[0]);
          } else {
            statusHint.textContent = 'Keka page not open. Showing cached logs.';
            statusHint.style.backgroundColor = '#fffbeb';
            statusHint.style.borderColor = '#fef3c7';
            statusHint.style.color = '#b45309';
            setTimeout(() => { statusHint.style.display = 'none'; }, 3000);
          }
        });
      }
    });
  }

  function executeScraperOnTab(tab) {
    chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: scrapeKekaTabContext
    }, (results) => {
      if (chrome.runtime.lastError) {
        statusHint.textContent = 'Error: ' + chrome.runtime.lastError.message;
        statusHint.style.backgroundColor = '#fef2f2';
        statusHint.style.borderColor = '#fee2e2';
        statusHint.style.color = '#ef4444';
        return;
      }

      if (!results || !results[0] || !results[0].result) {
        statusHint.textContent = 'Failed to locate Keka page elements.';
        statusHint.style.backgroundColor = '#fffbeb';
        statusHint.style.borderColor = '#fef3c7';
        statusHint.style.color = '#b45309';
        return;
      }

      const scraped = results[0].result;
      const scrapedRequests = scraped.requests || [];

      // Plausibility guard: reject logs containing any time in the "future" relative
      // to now — those were scraped from a previous day's open panel, not today
      let scrapedLogs = scraped.logs || [];
      if (scrapedLogs.length > 0) {
        const now = new Date();
        const nowSecs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
        function logTimeToSecs(timeStr) {
          const m = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
          if (!m) return 0;
          let h = parseInt(m[1]);
          const mins = parseInt(m[2]);
          const secs = m[3] ? parseInt(m[3]) : 0;
          const ampm = m[4] ? m[4].toUpperCase() : '';
          if (ampm === 'PM' && h !== 12) h += 12;
          if (ampm === 'AM' && h === 12) h = 0;
          return h * 3600 + mins * 60 + secs;
        }
        const allFromToday = scrapedLogs.every(log => logTimeToSecs(log.time) <= nowSecs + 120);
        if (!allFromToday) scrapedLogs = [];
      }

      // Save logs and merge requests
      chrome.storage.local.get(['kekaRequests', 'requestsDate', 'manualDeduction'], (result) => {
        let storedRequests = result.kekaRequests || [];
        let storedDate = result.requestsDate || '';
        const todayStr = new Date().toISOString().split('T')[0];
        const manualDeduction = parseFloat(result.manualDeduction) || 0.0;

        // Clear stored requests from previous days
        if (storedDate !== todayStr) {
          storedRequests = [];
          storedDate = todayStr;
        }

        if (scrapedRequests.length > 0) {
          storedRequests = scrapedRequests;
          storedDate = todayStr;
        }

        const saveData = {
          kekaRequests: storedRequests,
          requestsDate: storedDate
        };
        // Only overwrite stored logs if we got valid logs from today
        if (scrapedLogs.length > 0) {
          saveData.kekaLogs = scrapedLogs;
          saveData.kekaLogsDate = todayStr;
        }

        chrome.storage.local.set(saveData, () => {
          renderLogs(scrapedLogs);
          calculateTimes(scrapedLogs, storedRequests, manualDeduction);
          
          if (scrapedRequests.length > 0) {
            statusHint.textContent = `Synced requests & logs successfully!`;
          } else {
            statusHint.textContent = 'Synced logs successfully!';
          }
          statusHint.style.backgroundColor = '#f0fdf4';
          statusHint.style.borderColor = '#bbf7d0';
          statusHint.style.color = '#166534';
          setTimeout(() => { statusHint.style.display = 'none'; }, 2000);
        });
      });
    });
  }

  // Handle manual "Leave Early" inputs
  earlyLeaveInput.addEventListener('input', () => {
    let val = parseFloat(earlyLeaveInput.value);
    if (isNaN(val) || val < 0) val = 0.0;
    if (val > 10.0) val = 10.0;

    const todayStr = new Date().toISOString().split('T')[0];
    chrome.storage.local.set({ manualDeduction: val, manualDeductionDate: todayStr }, () => {
      chrome.storage.local.get(['kekaLogs', 'kekaRequests', 'requestsDate'], (result) => {
        const logs = result.kekaLogs || [];
        const todayStr = new Date().toISOString().split('T')[0];
        const requestsDate = result.requestsDate || '';
        const requests = (requestsDate === todayStr) ? (result.kekaRequests || []) : [];
        
        calculateTimes(logs, requests, val);
      });
    });
  });

  // Load cached storage values immediately
  loadAndCalculate();
  // Proactively run active sync on popup open
  syncKekaData();

  // Set up live ticking interval to update time and estimated out in real-time
  setInterval(loadAndCalculate, 1000);
});

// Executed inside the tab's DOM directly
async function scrapeKekaTabContext() {
  let parsedLogs = [];
  let parsedRequests = [];
  
  // Robust date matcher
  function isTodayDateText(text) {
    const lower = text.toLowerCase().trim();
    const today = new Date();
    const day = today.getDate();
    const monthShort = today.toLocaleDateString('en-US', { month: 'short' }).toLowerCase();
    const monthLong = today.toLocaleDateString('en-US', { month: 'long' }).toLowerCase();
    const weekdayShort = today.toLocaleDateString('en-US', { weekday: 'short' }).toLowerCase();
    const weekdayLong = today.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase();

    const formats = [
      `${weekdayShort}, ${day} ${monthShort}`,
      `${weekdayShort} ${day} ${monthShort}`,
      `${weekdayLong}, ${day} ${monthShort}`,
      `${weekdayLong} ${day} ${monthShort}`,
      `${weekdayShort}, ${day} ${monthLong}`,
      `${weekdayShort} ${day} ${monthLong}`,
      `${weekdayLong}, ${day} ${monthLong}`,
      `${weekdayLong} ${day} ${monthLong}`,
      `${day} ${monthShort}`,
      `${day} ${monthLong}`
    ];

    for (const f of formats) {
      if (lower.includes(f)) {
        if (!f.includes(weekdayShort) && !f.includes(weekdayLong)) {
          if (lower.includes('shift') || lower.includes('timings') || lower.includes('policy')) {
            continue;
          }
        }
        return true;
      }
    }

    const monthNum = today.getMonth() + 1;
    const monthNumStr = monthNum.toString().padStart(2, '0');
    const dayNumStr = day.toString().padStart(2, '0');
    
    const numericFormats = [
      `${dayNumStr}/${monthNumStr}`,
      `${day}/${monthNum}`,
      `${monthNumStr}/${dayNumStr}`,
      `${dayNumStr}-${monthNumStr}`,
      `${day}-${monthNum}`
    ];

    for (const nf of numericFormats) {
      if (lower.includes(nf)) {
        return true;
      }
    }

    return false;
  }

  // Find today's table row
  function findTodayRow() {
    const rows = Array.from(document.querySelectorAll('tr, .db-row, .table-row, .grid-row, .list-row'));
    let todayRow = null;

    for (const row of rows) {
      const text = (row.innerText || '').trim();
      if (isTodayDateText(text)) {
        const childRows = Array.from(row.querySelectorAll('tr, .db-row, .table-row, .grid-row, .list-row'));
        const hasChildRowToday = childRows.some(r => isTodayDateText(r.innerText || ''));
        if (!hasChildRowToday) {
          todayRow = row;
          break;
        }
      }
    }

    if (!todayRow) {
      const allElements = Array.from(document.querySelectorAll('*'));
      const leafDateElements = allElements.filter(el => {
        const txt = (el.innerText || '').trim();
        if (!isTodayDateText(txt)) return false;
        return !Array.from(el.children).some(child => isTodayDateText(child.innerText || ''));
      });

      for (const dateEl of leafDateElements) {
        let p = dateEl.parentElement;
        for (let depth = 0; depth < 5; depth++) {
          if (!p || p.tagName === 'BODY' || p.tagName === 'HTML') break;
          const rect = p.getBoundingClientRect();
          if (rect.width > 200 && p.children.length > 1) {
            todayRow = p;
            break;
          }
          p = p.parentElement;
        }
        if (todayRow) break;
      }
    }

    return todayRow;
  }

  // Extract element tooltip
  function getElementTooltip(el) {
    if (!el) return '';
    const attrs = [
      'title', 'tooltip', 'ng-reflect-tooltip', 'ng-reflect-message', 
      'mattooltip', 'aria-label', 'data-original-title', 'data-tip',
      'ng-reflect-tooltip-value', 'custom-tooltip'
    ];
    for (const attr of attrs) {
      const val = el.getAttribute(attr);
      if (val && val.trim()) return val.trim();
    }
    const titleEl = el.querySelector('title');
    if (titleEl && titleEl.textContent.trim()) {
      return titleEl.textContent.trim();
    }
    if (el.attributes) {
      for (let i = 0; i < el.attributes.length; i++) {
        const attr = el.attributes[i];
        const name = attr.name.toLowerCase();
        if (name.includes('tooltip') || name.includes('message') || name.includes('reflect') || name.includes('label')) {
          if (attr.value && attr.value.trim()) return attr.value.trim();
        }
      }
    }
    return '';
  }

  // 1. Click today's status cell if status is not "present"
  try {
    const todayRow = findTodayRow();
    if (todayRow) {
      const rowRect = todayRow.getBoundingClientRect();
      if (rowRect.width > 0 && rowRect.height > 0) {
        const logColumnMinX = rowRect.left + rowRect.width * 0.78;
        const descendants = Array.from(todayRow.querySelectorAll('*'));
        
        const logElements = descendants.filter(el => {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          const centerX = rect.left + rect.width / 2;
          return centerX >= logColumnMinX;
        });

        if (logElements.length > 0) {
          let clickTarget = null;
          let statusTooltip = '';

          for (const el of logElements) {
            const tooltip = getElementTooltip(el);
            if (tooltip) {
              statusTooltip = tooltip;
              clickTarget = el;
              break;
            }
          }

          if (!clickTarget) {
            const sortedByArea = [...logElements].sort((a, b) => {
              const rectA = a.getBoundingClientRect();
              const rectB = b.getBoundingClientRect();
              return (rectA.width * rectA.height) - (rectB.width * rectB.height);
            });
            clickTarget = sortedByArea[0];
          }

          let shouldClick = true;
          if (statusTooltip && statusTooltip.toLowerCase() === 'present') {
            shouldClick = false;
          }

          if (clickTarget && shouldClick) {
            const originalOutline = clickTarget.style.outline;
            clickTarget.style.outline = '2px dashed #6366f1';
            setTimeout(() => { clickTarget.style.outline = originalOutline; }, 500);

            let bubbleEl = clickTarget;
            for (let depth = 0; depth < 4; depth++) {
              if (!bubbleEl || bubbleEl === todayRow) break;
              bubbleEl.click();
              const ev = new MouseEvent('click', {
                view: window,
                bubbles: true,
                cancelable: true
              });
              bubbleEl.dispatchEvent(ev);
              bubbleEl = bubbleEl.parentElement;
            }
            
            await new Promise(resolve => setTimeout(resolve, 1500));
          }
        }
      }
    }
  } catch (err) {
    console.error('Clicking status icon failed:', err);
  }

  // 2. Punch Logs Scraping
  try {
    const timeWithSecsRegex = /(\d{1,2}):(\d{2}):(\d{2})\s*(AM|PM)/i;
    const timeNoSecsRegex = /(\d{1,2}):(\d{2})\s*(AM|PM)/i;

    function isLiveClockTime(timeStr) {
      const m = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
      if (!m) return false;
      let h = parseInt(m[1]);
      const mins = parseInt(m[2]);
      const secs = m[3] ? parseInt(m[3]) : 0;
      const ampm = m[4] ? m[4].toUpperCase() : '';
      if (ampm === 'PM' && h !== 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      const now = new Date();
      const nowSecs = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      return Math.abs((h * 3600 + mins * 60 + secs) - nowSecs) <= 30;
    }

    function isLeafWithTime(el, regex) {
      const txt = (el.innerText || '').trim();
      if (!regex.test(txt)) return false;
      if (isLiveClockTime(txt)) return false;
      return !Array.from(el.children).some(child => regex.test(child.innerText || ''));
    }

    const allElements = Array.from(document.querySelectorAll('*'));
    let punchElements = allElements.filter(el => isLeafWithTime(el, timeWithSecsRegex));
    let usedRegex = timeWithSecsRegex;

    if (punchElements.length === 0) {
      punchElements = allElements.filter(el => isLeafWithTime(el, timeNoSecsRegex));
      usedRegex = timeNoSecsRegex;
    }

    if (punchElements.length > 0) {
      const parentGroups = new Map();
      punchElements.forEach(el => {
        let p = el.parentElement;
        for (let depth = 0; depth < 3; depth++) {
          if (!p) break;
          if (!parentGroups.has(p)) parentGroups.set(p, []);
          parentGroups.get(p).push(el);
          p = p.parentElement;
        }
      });

      let bestContainer = null;
      let maxCount = 0;
      for (const [container, items] of parentGroups.entries()) {
        if (container.tagName === 'BODY' || container.tagName === 'HTML') continue;
        const uniqueItems = Array.from(new Set(items));
        if (uniqueItems.length > maxCount) {
          maxCount = uniqueItems.length;
          bestContainer = container;
        }
      }

      if (bestContainer) {
        const containerLeaves = Array.from(bestContainer.querySelectorAll('*'))
          .filter(el => isLeafWithTime(el, usedRegex));
        
        const extractedTimes = [];
        containerLeaves.forEach(el => {
          const txt = (el.innerText || '').trim();
          const match = txt.match(usedRegex);
          if (match) extractedTimes.push(match[0].trim());
        });

        const uniqueTimes = [...new Set(extractedTimes)];

        function timeToSeconds(tStr) {
          const m = tStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
          if (!m) return 0;
          let h = parseInt(m[1]);
          const mins = parseInt(m[2]);
          const secs = m[3] ? parseInt(m[3]) : 0;
          const ampm = m[4] ? m[4].toUpperCase() : '';
          if (ampm === 'PM' && h !== 12) h += 12;
          if (ampm === 'AM' && h === 12) h = 0;
          return h * 3600 + mins * 60 + secs;
        }

        uniqueTimes.sort((a, b) => timeToSeconds(a) - timeToSeconds(b));
        let type = 'IN';
        uniqueTimes.forEach(timeStr => {
          parsedLogs.push({ type: type, time: timeStr, location: 'Office' });
          type = (type === 'IN') ? 'OUT' : 'IN';
        });
      }
    }
  } catch (e) {
    console.error('Smart container punch scraping failed:', e);
  }

  if (parsedLogs.length === 0) {
    try {
      const listItems = document.querySelectorAll('.attendance-logs .activity-log-item, .attendance-timeline .log-item, .time-log-entry, tr.log-row');
      listItems.forEach(item => {
        const text = item.innerText || '';
        let type = 'IN';
        if (text.toUpperCase().includes('OUT') || text.toUpperCase().includes('EXIT') || text.toUpperCase().includes('BREAK')) {
          type = 'OUT';
        }
        const timeMatch = text.match(/(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)/) || text.match(/(\d{1,2}:\d{2}:\d{2}\s*(?:AM|PM|am|pm)?)/);
        const logTime = timeMatch ? timeMatch[0] : '09:00 AM';
        parsedLogs.push({ type: type, time: logTime, location: 'Office' });
      });
    } catch (err) {
      console.error('Fallback DOM logs scraping failed:', err);
    }
  }

  try {
    const rows = document.querySelectorAll('tr, .request-card, .request-item, .activity-log-item, .leave-item, .leave-request-item');
    rows.forEach(el => {
      const text = el.innerText || '';
      const upperText = text.toUpperCase();
      
      if (
        (upperText.includes('LEAVE') || upperText.includes('REGULARIZ') || upperText.includes('WFH') || upperText.includes('WORK FROM HOME') || upperText.includes('HALF DAY') || upperText.includes('ON DUTY') || upperText.includes('OD ')) &&
        (upperText.includes('PENDING') || upperText.includes('APPROVED') || upperText.includes('APPLIED'))
      ) {
        let leaveType = 'Leave Request';
        if (upperText.includes('HALF DAY') || upperText.includes('0.5 DAY') || upperText.includes('FIRST HALF') || upperText.includes('SECOND HALF')) {
          leaveType = 'Half-Day Leave';
        } else if (upperText.includes('SICK')) {
          leaveType = 'Sick Leave';
        } else if (upperText.includes('CASUAL')) {
          leaveType = 'Casual Leave';
        } else if (upperText.includes('PRIVILEGE')) {
          leaveType = 'Privilege Leave';
        } else if (upperText.includes('WFH') || upperText.includes('WORK FROM HOME')) {
          leaveType = 'Work From Home';
        } else if (upperText.includes('ON DUTY') || upperText.includes('OD ')) {
          leaveType = 'On Duty';
        } else if (upperText.includes('REGULARIZ')) {
          leaveType = 'Regularization';
        }

        const dateMatch = text.match(/(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})|(\d{1,2}[-\/]\d{1,2}[-\/]\d{4})|((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2})/i);
        const requestDate = dateMatch ? dateMatch[0] : '';
        let duration = 0;
        if (upperText.includes('HALF DAY') || upperText.includes('0.5 DAY') || upperText.includes('FIRST HALF') || upperText.includes('SECOND HALF')) {
          duration = 0.5;
        } else if (upperText.includes('1 DAY') || upperText.includes('FULL DAY') || upperText.includes('1.0 DAY')) {
          duration = 1.0;
        } else {
          const hourMatch = text.match(/(\d+(?:\.\d+)?)\s*hrs/i) || text.match(/(\d+(?:\.\d+)?)\s*hours/i);
          if (hourMatch) duration = parseFloat(hourMatch[1]) / 8.0;
        }

        let status = 'Pending';
        if (upperText.includes('APPROVED')) status = 'Approved';
        else if (upperText.includes('REJECTED')) status = 'Rejected';
        else if (upperText.includes('CANCELLED')) status = 'Cancelled';

        const isDup = parsedRequests.some(r => r.date === requestDate && r.leaveType === leaveType && r.duration === duration);
        if (!isDup && (requestDate || duration > 0)) {
          parsedRequests.push({ leaveType, date: requestDate, duration, status });
        }
      }
    });
  } catch(e) {
    console.error('Request DOM scraping failed:', e);
  }

  return {
    logs: parsedLogs,
    requests: parsedRequests,
    origin: window.location.origin
  };
}