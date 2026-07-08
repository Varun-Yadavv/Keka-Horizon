let lastHash = "";
let hasClickedTodayCell = false;
let lastClickedTodayAt = 0;
const TODAY_RECLICK_INTERVAL = 3 * 60 * 1000; // re-click today's row every 3 min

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

// Click today's status cell
async function attemptClickTodayStatusCell() {
  const todayRow = findTodayRow();
  if (!todayRow) return false;

  const rowRect = todayRow.getBoundingClientRect();
  if (rowRect.width === 0 || rowRect.height === 0) return false;

  const logColumnMinX = rowRect.left + rowRect.width * 0.78; // Rightmost 22%
  const descendants = Array.from(todayRow.querySelectorAll('*'));
  
  const logElements = descendants.filter(el => {
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return false;
    const centerX = rect.left + rect.width / 2;
    return centerX >= logColumnMinX;
  });

  if (logElements.length === 0) return false;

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

  if (clickTarget) {
    if (statusTooltip && statusTooltip.toLowerCase() === 'present') {
      console.log('Keka Tracker (Content): Status is already "present". Skipping click.');
      return true; // Handled
    }

    console.log('Keka Tracker (Content): Automatically tapping status cell:', clickTarget, 'with tooltip:', statusTooltip);
    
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
    return true;
  }

  return false;
}

// Scrape today's punch logs and request statuses
function scrapePunchesAndRequests() {
  let parsedLogs = [];
  let parsedRequests = [];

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
          if (!parentGroups.has(p)) {
            parentGroups.set(p, []);
          }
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
          if (match) {
            extractedTimes.push(match[0].trim());
          }
        });

        const uniqueTimes = [];
        extractedTimes.forEach(t => {
          if (!uniqueTimes.includes(t)) {
            uniqueTimes.push(t);
          }
        });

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
          parsedLogs.push({
            type: type,
            time: timeStr,
            location: 'Office'
          });
          type = (type === 'IN') ? 'OUT' : 'IN';
        });
      }
    }
  } catch (e) {
    console.error('Keka Tracker Scraper Error:', e);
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
        parsedLogs.push({
          type: type,
          time: logTime,
          location: 'Office'
        });
      });
    } catch (err) {}
  }

  // Scrape requests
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
          if (hourMatch) {
            const hrs = parseFloat(hourMatch[1]);
            duration = hrs / 8.0;
          }
        }

        let status = 'Pending';
        if (upperText.includes('APPROVED')) {
          status = 'Approved';
        } else if (upperText.includes('REJECTED')) {
          status = 'Rejected';
        } else if (upperText.includes('CANCELLED')) {
          status = 'Cancelled';
        }

        const isDup = parsedRequests.some(r => r.date === requestDate && r.leaveType === leaveType && r.duration === duration);
        if (!isDup && (requestDate || duration > 0)) {
          parsedRequests.push({
            leaveType: leaveType,
            date: requestDate,
            duration: duration,
            status: status
          });
        }
      }
    });
  } catch(e) {}

  return {
    logs: parsedLogs,
    requests: parsedRequests
  };
}

// Background sync loop
async function runBackgroundSync() {
  const currentHash = window.location.hash || "";
  
  if (currentHash !== lastHash) {
    lastHash = currentHash;
    hasClickedTodayCell = false;
    lastClickedTodayAt = 0;
  }

  // Only execute when the user is viewing their daily attendance logs page
  if (currentHash.includes('/me/attendance/logs')) {
    // Reset click flag every 3 minutes so today's row is re-clicked even after
    // the user navigated to a previous day's log (which may have overwritten storage)
    if (hasClickedTodayCell && (Date.now() - lastClickedTodayAt) > TODAY_RECLICK_INTERVAL) {
      hasClickedTodayCell = false;
    }

    // 1. Attempt automated cell click if not done yet
    if (!hasClickedTodayCell) {
      const clicked = await attemptClickTodayStatusCell();
      if (clicked) {
        hasClickedTodayCell = true;
        lastClickedTodayAt = Date.now();
      }
    }

    // 2. Perform scraper sync and save in Chrome storage
    // Brief pause so any just-opened punch panel has time to render
    await new Promise(resolve => setTimeout(resolve, 300));
    const scraped = scrapePunchesAndRequests();

    // Plausibility guard: reject scraped logs that contain any time in the "future"
    // relative to now — those came from a previous day's open panel, not today
    if (scraped.logs && scraped.logs.length > 0) {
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

      const allFromToday = scraped.logs.every(log => logTimeToSecs(log.time) <= nowSecs + 120);
      if (!allFromToday) {
        return; // Scraped times are from a previous day's panel — skip saving
      }
    }

    if (scraped.logs && scraped.logs.length > 0) {
      chrome.storage.local.get(['kekaRequests', 'requestsDate'], (result) => {
        let storedRequests = result.kekaRequests || [];
        let storedDate = result.requestsDate || '';
        const todayStr = new Date().toISOString().split('T')[0];

        if (storedDate !== todayStr) {
          storedRequests = [];
          storedDate = todayStr;
        }

        if (scraped.requests && scraped.requests.length > 0) {
          storedRequests = scraped.requests;
          storedDate = todayStr;
        }

        chrome.storage.local.set({
          kekaLogs: scraped.logs,
          kekaLogsDate: todayStr,
          kekaRequests: storedRequests,
          requestsDate: storedDate
        });
      });
    }
  }
}

// Run the sync loop every 1.5 seconds to capture navigation and active updates
setInterval(runBackgroundSync, 1500);

// Initialize immediately
setTimeout(runBackgroundSync, 1000);
