const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
const isLowPerformance = isMobile || window.innerWidth < 768;

// Tắt particle và eye animation trên mobile
if (isLowPerformance) {
  document.querySelectorAll('.particle').forEach(p => p.remove());
}

document.addEventListener("DOMContentLoaded", () => {
  const Typed = window.Typed
  if (!Typed) {
    console.error("typed library not found")
  }

  const visitorsCountEl = document.getElementById("visitors-count")

  function postJsonBeacon(url, payload) {
    try {
      if (!("sendBeacon" in navigator)) return false
      const blob = new Blob([JSON.stringify(payload)], { type: "application/json" })
      return navigator.sendBeacon(url, blob)
    } catch {
      return false
    }
  }

  function trackEvent(eventName, extra = {}) {
    const payload = {
      event: eventName,
      path: window.location.pathname,
      ref: document.referrer || "",
      ...extra,
    }

    const ok = postJsonBeacon("/api/track", payload)
    if (ok) return

    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => { })
  }

  async function refreshVisitorCount() {
    if (!visitorsCountEl) return
    try {
      const res = await fetch("/api/visits?limit=0", { cache: "no-store" })
      const data = await res.json().catch(() => ({}))
      if (typeof data.total === "number") visitorsCountEl.textContent = String(data.total)
    } catch {
      visitorsCountEl.textContent = "0"
    }
  }

  trackEvent("view")
  refreshVisitorCount()
  setInterval(refreshVisitorCount, 30000)

  const prefersReducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  const cursorEl = document.getElementById("cursor")

  if (!isLowPerformance && !prefersReducedMotion && cursorEl) {
    document.body.classList.add("cursor-enabled")

    let mouseX = window.innerWidth / 2
    let mouseY = window.innerHeight / 2
    let cursorX = mouseX
    let cursorY = mouseY

    function onMove(e) {
      mouseX = e.clientX
      mouseY = e.clientY
      const hue = Math.floor(((mouseX + mouseY) * 0.25 + Date.now() * 0.02) % 360)
      cursorEl.style.setProperty("--cursor-hue", String(hue))
      cursorEl.classList.add("is-visible")
    }

    document.addEventListener("mousemove", onMove, { passive: true })
    document.addEventListener("mouseenter", () => cursorEl.classList.add("is-visible"))
    document.addEventListener("mouseleave", () => cursorEl.classList.remove("is-visible"))

    function animateCursor() {
      // Smooth follow
      cursorX += (mouseX - cursorX) * 0.22
      cursorY += (mouseY - cursorY) * 0.22
      cursorEl.style.transform = `translate3d(${cursorX - 9}px, ${cursorY - 9}px, 0)`
      requestAnimationFrame(animateCursor)
    }

    animateCursor()
  }

  function detectAndRedirectFromInApp() {
    const ua = navigator.userAgent || navigator.vendor || window.opera;
    const currentUrl = window.location.href;

    const isFacebook = /FBAN|FBAV|FB_IAB/i.test(ua);
    const isInstagram = /Instagram/i.test(ua);
    const isTwitter = /Twitter|TwitterAndroid|TwitterBlackberry|TwitteriPhone|TwitterAndroidFennec/i.test(ua);
    const isInApp = isFacebook || isInstagram || isTwitter;

    if (isInApp && !sessionStorage.getItem('inAppRedirected')) {
      sessionStorage.setItem('inAppRedirected', 'true');
      console.log("Detected in-app browser:", { isFacebook, isInstagram, isTwitter });

      const isAndroid = /Android/i.test(ua);
      const isIOS = /iPhone|iPad|iPod/i.test(ua);

      function showInAppWarning() {
        if (sessionStorage.getItem('inAppWarningDisplayed')) return;
        sessionStorage.setItem('inAppWarningDisplayed', 'true');

        document.body.innerHTML = `
          <div style="display: flex; flex-direction: column; align-items: center; justify-content: center; height: 100vh; background: white; font-family: Arial, sans-serif; text-align: center; padding: 20px;">
            <h1 style="color: #333; font-size: 24px; margin-bottom: 20px;">Please Open in External Browser</h1>
            <p style="color: #666; font-size: 16px; margin-bottom: 30px; max-width: 80%;">This website is designed to work best in an external browser like Chrome or Safari. Please open the link in an external browser to continue.</p>
            <button id="open-browser-btn" style="padding: 12px 24px; font-size: 16px; background: #007bff; color: white; border: none; border-radius: 5px; cursor: pointer; transition: background 0.3s;">Open in Browser</button>
          </div>
        `;

        const openButton = document.getElementById('open-browser-btn');
        if (openButton) {
          openButton.addEventListener('click', () => {
            console.log("Open in Browser button clicked");
            promptForExternalBrowser(currentUrl, isIOS);
          });
        } else {
          console.error("Open in Browser button not found");
        }
      }

      function promptForExternalBrowser(url, isIOS) {
        console.log("Prompting for external browser, URL:", url, "isIOS:", isIOS);
        if (confirm('Trang này hoạt động tốt hơn trong trình duyệt ngoài (Chrome/Safari). Bạn có muốn mở link?')) {
          console.log("User confirmed to open in external browser");
          if (isAndroid) {
            const intentUrl = `intent://${url.replace('https://', '').replace('http://', '')}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
            console.log("Attempting Android intent:", intentUrl);
            window.location.href = intentUrl;
            setTimeout(() => {
              if (document.visibilityState === 'visible') {
                console.log("Android intent failed, showing warning");
                showInAppWarning();
              }
            }, 2000);
          } else if (isIOS) {
            const chromeUrl = `googlechrome://browse?url=${encodeURIComponent(url)}`;
            console.log("Attempting iOS Chrome URL:", chromeUrl);
            const link = document.createElement('a');
            link.href = chromeUrl;
            link.style.display = 'none';
            document.body.appendChild(link);
            link.click();
            setTimeout(() => {
              if (document.visibilityState === 'visible') {
                console.log("iOS Chrome URL failed, showing warning");
                showInAppWarning();
              }
            }, 1000);
          } else {
            console.log("Attempting fallback window.open");
            window.open(url, '_blank');
            setTimeout(() => {
              if (document.visibilityState === 'visible') {
                console.log("Fallback window.open failed, showing warning");
                showInAppWarning();
              }
            }, 1000);
          }
        } else {
          console.log("User cancelled, showing warning");
          showInAppWarning();
        }
      }

      if (isAndroid) {
        const intentUrl = `intent://${currentUrl.replace('https://', '').replace('http://', '')}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(currentUrl)};end`;
        console.log("Initial Android intent:", intentUrl);
        window.location.href = intentUrl;
        setTimeout(() => {
          if (document.visibilityState === 'visible') {
            console.log("Initial Android intent failed, showing warning");
            showInAppWarning();
          }
        }, 2000);
      } else if (isIOS) {
        const chromeUrl = `googlechrome://browse?url=${encodeURIComponent(currentUrl)}`;
        console.log("Initial iOS Chrome URL:", chromeUrl);
        const link = document.createElement('a');
        link.href = chromeUrl;
        link.style.display = 'none';
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          if (document.visibilityState === 'visible') {
            console.log("Initial iOS Chrome URL failed, prompting");
            promptForExternalBrowser(currentUrl, true);
          }
        }, 1000);
      } else {
        console.log("Initial fallback prompt");
        promptForExternalBrowser(currentUrl, false);
      }
      return true;
    }
    return false;
  }

  if (detectAndRedirectFromInApp()) {
    return;
  }

  if (Typed) {
    var typed = new Typed("#typewriter", {
    strings: ["Honkai Impact 3rd", "Honkai Star Rail,", "Genshin Impact", "Liên Minh Huyền Thoại", "Roblox", "Pubg Mobile", "Liên quân Mobile"],
    typeSpeed: 80,
    backSpeed: 40,
    backDelay: 2000,
    loop: true,
    showCursor: false,
    })
  }


  const dynamicOverlay = document.querySelector(".dynamic-overlay")

  function updateDynamicColors() {
    const baseHue = 185;
    const saturation = 85;
    const lightness = 60;

    document.documentElement.style.setProperty("--primary-color", `hsl(${baseHue}, ${saturation}%, ${lightness}%)`);
    document.documentElement.style.setProperty("--primary-light", `hsl(${baseHue}, ${saturation}%, 75%)`);
    document.documentElement.style.setProperty("--primary-dark", `hsl(${baseHue}, ${saturation}%, 40%)`);

    document.documentElement.style.setProperty("--accent-color", `hsl(${baseHue}, 100%, 95%)`);

    document.documentElement.style.setProperty("--background-dark", `hsl(${baseHue}, 30%, 8%)`);
    document.documentElement.style.setProperty("--surface-color", `hsla(${baseHue}, 70%, 60%, 0.2)`);

    document.documentElement.style.setProperty("--text-primary", `hsl(0, 0%, 100%)`);
    document.documentElement.style.setProperty("--text-secondary", `hsl(0, 0%, 85%)`);

    if (dynamicOverlay) {
      dynamicOverlay.style.background = `linear-gradient(
      135deg,
      hsla(${baseHue}, 70%, 25%, 0.3) 0%,
      hsla(${baseHue}, 60%, 35%, 0.4) 50%,
      hsla(${baseHue}, 80%, 45%, 0.5) 100%
    )`;
    }
  }


  updateDynamicColors();


  const volumeToggle = document.querySelector(".volume-toggle")
  const volumeControl = document.querySelector(".volume-control")
  const audio = document.getElementById("background-music")
  const volumeSlider = document.getElementById("volume")
  const introOverlay = document.getElementById("intro-overlay")

  if (!volumeToggle || !volumeControl || !audio || !volumeSlider || !introOverlay) {
    console.error("required elements not found")
    return
  }

  audio.volume = 0.5
  audio.muted = false

  introOverlay.addEventListener("click", (event) => {
    trackEvent("engage")
    createSparkleEffect(event.clientX, event.clientY)
    createFirework(event.clientX, event.clientY, 20)
    introOverlay.classList.add("zoom-out")

    setTimeout(() => {
      introOverlay.style.display = "none"
      document.body.classList.remove("overlay-active")
      const container = document.querySelector(".container")
      const countdown = document.querySelector(".countdown-container")
      if (container) container.classList.add("show")
      if (countdown) countdown.classList.add("show")
    }, 800)
    audio.play().then(() => fadeInAudio()).catch((error) => console.error("Audio error:", error))
  })

  function createSparkleEffect(x, y) {
    for (let i = 0; i < 12; i++) {
      const sparkle = document.createElement("div")
      sparkle.className = "sparkle"
      sparkle.style.left = x + "px"
      sparkle.style.top = y + "px"
      sparkle.style.animationDelay = i * 0.1 + "s"
      const angle = (i * 30 * Math.PI) / 180
      const distance = 50 + Math.random() * 50
      const dx = Math.cos(angle) * distance
      const dy = Math.sin(angle) * distance
      sparkle.style.setProperty("--dx", dx + "px")
      sparkle.style.setProperty("--dy", dy + "px")
      document.body.appendChild(sparkle)
      setTimeout(() => sparkle.remove(), 2000)
    }
  }

  function createFirework(x, y, count = 26) {
    if (isLowPerformance) return
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    const baseHue = Math.floor(((x + y) * 0.2 + Date.now() * 0.03) % 360)
    for (let i = 0; i < count; i++) {
      const p = document.createElement("div")
      p.className = "firework-particle"

      const angle = Math.random() * Math.PI * 2
      const distance = 80 + Math.random() * 120
      const dx = Math.cos(angle) * distance
      const dy = Math.sin(angle) * distance

      const hue = (baseHue + Math.floor(Math.random() * 80) - 40 + 360) % 360
      const size = 4 + Math.random() * 4

      p.style.left = x + "px"
      p.style.top = y + "px"
      p.style.width = size + "px"
      p.style.height = size + "px"
      p.style.setProperty("--dx", dx + "px")
      p.style.setProperty("--dy", dy + "px")
      p.style.setProperty("--hue", String(hue))

      document.body.appendChild(p)
      setTimeout(() => p.remove(), 950)
    }
  }

  document.addEventListener("click", (e) => {
    const t = e.target
    if (t && typeof t.closest === "function") {
      if (t.closest("#intro-overlay")) return
      if (t.closest(".volume-control")) return
    }
    createFirework(e.clientX, e.clientY, 28)
  }, { passive: true })

  function fadeInAudio() {
    audio.volume = 0
    const fadeInterval = setInterval(() => {
      if (audio.volume < volumeSlider.value) {
        audio.volume = Math.min(audio.volume + 0.05, volumeSlider.value)
      } else {
        clearInterval(fadeInterval)
      }
    }, 100)
  }

  volumeToggle.addEventListener("click", () => {
    audio.muted = !audio.muted
    const volumeIcon = volumeToggle.querySelector(".volume-icon")
    if (audio.muted) {
      volumeToggle.classList.add("mute")
      volumeIcon.innerHTML = `
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <line x1="23" y1="9" x2="17" y2="15"></line>
        <line x1="17" y1="9" x2="23" y2="15"></line>
      `
    } else {
      volumeToggle.classList.remove("mute")
      volumeIcon.innerHTML = `
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path>
      `
    }
    volumeToggle.style.transform = "scale(1.2)"
    setTimeout(() => volumeToggle.style.transform = "scale(1)", 150)
  })

  volumeSlider.addEventListener("input", function () {
    audio.volume = this.value
    if (audio.muted && this.value > 0) {
      audio.muted = false
      volumeToggle.classList.remove("mute")
      const volumeIcon = volumeToggle.querySelector(".volume-icon")
      volumeIcon.innerHTML = `
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        <path d="M19.07 4.93a10 20 0 0 1 0 14.14"></path>
      `
    }
  })

  const eye = document.querySelector(".eye")
  const pupil = document.querySelector(".pupil")

  if (eye && pupil && !isLowPerformance) {
    let targetX = 0
    let targetY = 0
    let currentX = 0
    let currentY = 0
    let searchTimer = 0
    let pauseTimer = 0
    let isPaused = false

    function animateEye() {
      if (!isPaused) {
        searchTimer++
        if (searchTimer > 30 + Math.random() * 30) {
          const angle = Math.random() * Math.PI * 2
          const distance = 6 + Math.random() * 6
          targetX = Math.cos(angle) * distance
          targetY = Math.sin(angle) * distance
          searchTimer = 0
          if (Math.random() < 0.3) {
            isPaused = true
            pauseTimer = 20 + Math.random() * 40
          }
        }

        const speed = 0.5 + Math.random() * 0.3
        currentX += (targetX - currentX) * speed
        currentY += (targetY - currentY) * speed

        if (Math.abs(targetX - currentX) < 0.5 && Math.abs(targetY - currentY) < 0.5) {
          currentX += (Math.random() - 0.5) * 1.2
          currentY += (Math.random() - 0.5) * 1.2
        }
      } else {
        pauseTimer--
        if (pauseTimer <= 0) {
          isPaused = false
        }
      }

      pupil.style.transform = `translate(calc(-50% + ${currentX}px), calc(-50% + ${currentY}px))`
      requestAnimationFrame(animateEye)
    }

    animateEye()
  }

  const discordId = "1080848303580782592"
  const discordLink = "https://discord.com/users/1080848303580782592"
  const defaultGameAvatar = "https://i.imgur.com/game-avatar.png"

  let lastActivityHash = ""
  let lastStatus = ""
  let currentActivity = null
  let intervalId = null
  let isFirstFetch = true

  function createActivityHash(activity) {
    if (!activity) return ""
    return `${activity.name || ""}-${activity.details || ""}-${activity.application_id || ""}-${activity.assets?.large_image || ""}`
  }

  function calculateTimeSpent(startTime) {
    const now = Date.now()
    const diffMs = now - startTime
    const diffSeconds = Math.floor(diffMs / 1000)
    const hours = Math.floor(diffSeconds / 3600)
    const minutes = Math.floor((diffSeconds % 3600) / 60)
    const seconds = diffSeconds % 60
    if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`
    else if (minutes > 0) return `${minutes}m ${seconds}s`
    else return `${seconds}s`
  }

  function updateTimePlayed() {
    const timePlayedValueElement = document.getElementById("time-played-value")
    if (currentActivity && currentActivity.timestamps && currentActivity.timestamps.start && timePlayedValueElement) {
      const timePlayed = calculateTimeSpent(currentActivity.timestamps.start)
      timePlayedValueElement.textContent = timePlayed
    }
  }

  async function fetchPresence() {
    try {
      const response = await fetch(`https://api.lanyard.rest/v1/users/${discordId}`)
      if (!response.ok) throw new Error(`HTTP Error! Status: ${response.status}`)
      const data = await response.json()
      const statusElement = document.getElementById("discord-status")
      if (!statusElement) {
        console.error("Discord status element not found")
        return
      }

      if (data.success) {
        const status = data.data.discord_status || "offline"
        const activities = data.data.activities || []
        const user = data.data.discord_user || {}
        const avatarDecoration = user.avatar_decoration_data?.asset || null

        currentActivity = activities.find(activity => activity.type === 0) || null
        const currentActivityHash = createActivityHash(currentActivity)

        if (isFirstFetch || status !== lastStatus || currentActivityHash !== lastActivityHash) {
          isFirstFetch = false
          lastActivityHash = currentActivityHash
          lastStatus = status

          if (intervalId) {
            clearInterval(intervalId)
            intervalId = null
          }

          const statusColors = {
            online: "#43b581",
            idle: "#faa61a",
            dnd: "#f04747",
            offline: "#747f8d",
          }

          const statusColor = statusColors[status] || statusColors.offline
          let output = ""

          const avatarUrl = user.avatar
            ? `https://cdn.discordapp.com/avatars/${discordId}/${user.avatar}.webp`
            : defaultGameAvatar
          const decorationUrl = avatarDecoration
            ? `https://cdn.discordapp.com/avatar-decoration-presets/${avatarDecoration}.png`
            : null

          output += `
            <div class="discord-avatar-container">
              <a href="${discordLink}" target="_blank">
                ${decorationUrl ? `<img class="discord-avatar-decoration" src="${decorationUrl}" alt="Avatar Decoration">` : ""}
                <img class="discord-avatar-main" src="${avatarUrl}" alt="Discord Avatar">
              </a>
              <span class="status-circle" style="background-color: ${statusColor};"></span>
            </div>`

          output += `<div class="status-text">`
          output += `<span style="color: var(--text-secondary);">Discord Status: </span>`

          if (status === "offline") {
            output += `<span class="status-label offline">Offline</span>`
          } else {
            output += `<span class="status-label" style="color: ${statusColor};">${status.charAt(0).toUpperCase() + status.slice(1)}</span>`
          }

          if (status !== "offline" && currentActivity) {
            const activity = currentActivity
            const details = activity.details || ""
            const state = activity.state || ""
            const gameInfo = [activity.name, details, state].filter(Boolean).join(" - ")
            output += `<p style="color: var(--primary-color); margin-top: 0.5rem;">Playing: ${gameInfo}</p>`
            if (activity.timestamps && activity.timestamps.start) {
              const timePlayed = calculateTimeSpent(activity.timestamps.start)
              output += `<p id="time-played" style="margin-top: 0.25rem;">Time: <span id="time-played-value">${timePlayed}</span></p>`
              intervalId = setInterval(updateTimePlayed, 1000)
            }
          } else if (status !== "offline") {
            output += `<p style="color: var(--text-secondary); margin-top: 0.5rem;">No Activity</p>`
          }
          output += `</div>`

          if (status !== "offline" && currentActivity) {
            let gameAvatarUrl = defaultGameAvatar
            const activity = currentActivity
            if (activity.assets && activity.assets.large_image) {
              const imageId = activity.assets.large_image
              if (!imageId.startsWith("mp:external/") && imageId.match(/^[0-9]+$/)) {
                gameAvatarUrl = `https://cdn.discordapp.com/app-assets/${activity.application_id}/${imageId}.png`
              } else if (imageId.startsWith("mp:external/")) {
                const urlMatch = imageId.match(/mp:external\/[^/]+\/(.+)/)
                if (urlMatch && urlMatch[1]) {
                  let extractedUrl = decodeURI(urlMatch[1]).trim()
                  if (extractedUrl.startsWith("https/")) extractedUrl = extractedUrl.replace(/^https\//, "https://")
                  else if (!extractedUrl.startsWith("http://") && !extractedUrl.startsWith("https://")) extractedUrl = "https://" + extractedUrl
                  extractedUrl = extractedUrl.replace(/^https:\/\/https:\/\//, "https://")
                  gameAvatarUrl = extractedUrl
                }
              }
            }
            output += `
              <div class="game-avatar">
                <img src="${gameAvatarUrl}" alt="Game Avatar">
              </div>`
          }

          statusElement.style.opacity = "0"
          setTimeout(() => {
            statusElement.innerHTML = output
            statusElement.style.opacity = "1"
          }, 200)
        }
      } else {
        statusElement.innerHTML = '<div class="status-text"><span style="color: var(--text-secondary);">Discord: Not connected</span></div>'
      }
      setTimeout(fetchPresence, 5000)
    } catch (error) {
      console.error("discord connection error:", error)
      const statusElement = document.getElementById("discord-status")
      if (statusElement) {
        statusElement.innerHTML = '<div class="status-text"><span style="color: #ff6b6b;">Discord: Connection failed</span></div>'
      }
      setTimeout(fetchPresence, 10000)
    }
  }

  setTimeout(() => fetchPresence(), 1000)

  // --- Dynamic Event Countdown Logic ---
  const events = [
    { name: "Tết Dương Lịch", day: 1, month: 1 }, // 1 Jan
    { name: "Valentine's Day", day: 14, month: 2 }, // 14 Feb
    { name: "Quốc Tế Phụ Nữ", day: 8, month: 3 }, // 8 Mar
    { name: "Giải Phóng Miền Nam", day: 30, month: 4 }, // 30 Apr
    { name: "Quốc Tế Lao Động", day: 1, month: 5 }, // 1 May
    { name: "Quốc Tế Thiếu Nhi", day: 1, month: 6 }, // 1 Jun
    { name: "Quốc Khánh Việt Nam", day: 2, month: 9 }, // 2 Sep
    { name: "Phụ Nữ Việt Nam", day: 20, month: 10 }, // 20 Oct
    { name: "Halloween", day: 31, month: 10 }, // 31 Oct
    { name: "Nhà Giáo Việt Nam", day: 20, month: 11 }, // 20 Nov
    { name: "Giáng Sinh", day: 25, month: 12 }, // 25 Dec
  ];

  // Logic test countdown
  const urlParams = new URLSearchParams(window.location.search);
  if (urlParams.get('test')) {
    const now = new Date();
    // Add a test event 10 seconds from now
    // Note: Date constructor handles overflow (e.g. seconds > 59)
    events.unshift({
      name: "Valentine's Day",
      day: now.getDate(),
      month: now.getMonth() + 1,
      hour: now.getHours(),
      minute: now.getMinutes(),
      second: now.getSeconds() + 10
    });
  }

  // Lunar New Year (Tet) approximation table (Gregorian dates)
  const lunarNewYears = {
    2025: { day: 29, month: 1 },
    2026: { day: 17, month: 2 },
    2027: { day: 6, month: 2 },
    2028: { day: 26, month: 1 },
    2029: { day: 13, month: 2 },
    2030: { day: 3, month: 2 }
  };

  function getNextEvent() {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth() + 1; // 1-indexed
    const currentDay = now.getDate();

    let candidates = [];

    // Add fixed holidays
    events.forEach(e => {
      let eventDate = new Date(currentYear, e.month - 1, e.day, e.hour || 0, e.minute || 0, e.second || 0);
      // If event has passed this year, set to next year
      // Fix: Check if it's strictly in the past AND NOT today
      if (eventDate < now && eventDate.toDateString() !== now.toDateString()) {
        eventDate.setFullYear(currentYear + 1);
      }
      candidates.push({ ...e, date: eventDate });
    });

    // Add Lunar New Year
    let tetDateVal = lunarNewYears[currentYear];
    if (tetDateVal) {
      let tetDate = new Date(currentYear, tetDateVal.month - 1, tetDateVal.day);
      if (tetDate < now && tetDate.toDateString() !== now.toDateString()) {
        // Check next year's Tet
        const nextTetVal = lunarNewYears[currentYear + 1];
        if (nextTetVal) {
          tetDate = new Date(currentYear + 1, nextTetVal.month - 1, nextTetVal.day);
          candidates.push({ name: "Tết Nguyên Đán", date: tetDate });
        }
      } else {
        candidates.push({ name: "Tết Nguyên Đán", date: tetDate });
      }
    }

    // Sort by date nearest to now
    candidates.sort((a, b) => a.date - b.date);

    // Filter out any that might have accidentally been added as passed (safety check)
    // actually standard loop above handles wrap around, so sorting puts nearest future first.
    // The only edge case is "today", but code checks < now.

    return candidates[0];
  }

  function updateCountdown() {
    const now = new Date();
    // Use the logic getNextEvent but need to handle the case where "now" is the event time
    // getNextEvent logic skips "today" if time has passed, but for our test case or exact timing
    // we want to catch the transition.

    // We can just rely on getNextEvent returning the comprehensive list, but we might need to peek at the raw list if getNextEvent skips.
    // However, existing getNextEvent logic checks: if (eventDate < now && eventDate.getDate() !== currentDay)
    // So if it IS today, it returns it.

    const nextEvent = getNextEvent();

    if (!nextEvent) return;

    const diff = nextEvent.date - now;
    const eventNameEl = document.getElementById("event-name");

    // If diff is <= 0 (and it's the same day or just happened), show complete message
    // We use a small threshold (e.g. -1 day) to keep showing "Happy Event" for the rest of the day
    // But since getNextEvent might roll over to next year if we aren't careful, 
    // let's just say if diff is negative but small, or we can just clamp.

    // Actually, simple logic: if diff <= 0, it means we reached it. 
    // Since getNextEvent returns the event for *this year* if it is today, even if time passed?
    // Wait, getNextEvent logic:
    // if (eventDate < now && eventDate.getDate() !== currentDay) -> next year
    // So if eventDate < now BUT it is the same day -> it keeps THIS year (negative diff).
    // Perfect.

    if (diff <= 0) {
      // Determine greeting prefix
      const isEnglishEvent = /Valentine|Halloween|Christmas|New Year|Test/i.test(nextEvent.name);
      const prefix = isEnglishEvent ? "Happy" : "Chúc Mừng";

      if (eventNameEl) eventNameEl.innerHTML = `${prefix} ${nextEvent.name}! <br> <span style="font-size: 0.6em">🎉🎉🎉</span>`;

      const elDays = document.getElementById("days");
      const elHours = document.getElementById("hours");
      const elMinutes = document.getElementById("minutes");
      const elSeconds = document.getElementById("seconds");

      if (elDays) elDays.innerText = "00";
      if (elHours) elHours.innerText = "00";
      if (elMinutes) elMinutes.innerText = "00";
      if (elSeconds) elSeconds.innerText = "00";
      return;
    }

    if (eventNameEl) eventNameEl.textContent = nextEvent.name;

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    const elDays = document.getElementById("days");
    const elHours = document.getElementById("hours");
    const elMinutes = document.getElementById("minutes");
    const elSeconds = document.getElementById("seconds");

    if (elDays) elDays.innerText = days.toString().padStart(2, "0");
    if (elHours) elHours.innerText = hours.toString().padStart(2, "0");
    if (elMinutes) elMinutes.innerText = minutes.toString().padStart(2, "0");
    if (elSeconds) elSeconds.innerText = seconds.toString().padStart(2, "0");
  }

  setInterval(updateCountdown, 1000);
  updateCountdown();







  // --- Audio Visualizer Logic ---
  const canvas = document.getElementById("visualizer");
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

  if (canvas && audio) {
    const ctx = canvas.getContext("2d");
    let audioSource;
    let analyser;

    // Initialize on user interaction (audio play)
    audio.addEventListener("play", () => {
      if (!audioSource) {
        audioSource = audioCtx.createMediaElementSource(audio);
        analyser = audioCtx.createAnalyser();
        audioSource.connect(analyser);
        analyser.connect(audioCtx.destination);
        // Use a larger FFT size for smoother resolution
        analyser.fftSize = 512;

        const bufferLength = analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);

        function renderFrame() {
          requestAnimationFrame(renderFrame);
          analyser.getByteFrequencyData(dataArray);

          // Sync buffer size with display size
          canvas.width = window.innerWidth;
          canvas.height = window.innerHeight * 0.25; // 25vh
          // Better: use clientHeight to match CSS exactly if possible, but innerHeight * 0.25 is safer for consistency with CSS
          canvas.height = canvas.clientHeight || window.innerHeight * 0.25;

          // Calculate center vertical position
          const centerY = canvas.height / 2;

          // Calculate bar width based on canvas width and buffer length
          // Render only first 70% of bins to avoid empty space on right
          const renderLength = Math.floor(bufferLength * 0.7);
          const barWidth = (canvas.width / renderLength);
          let x = 0;

          ctx.clearRect(0, 0, canvas.width, canvas.height);

          for (let i = 0; i < renderLength; i++) {
            // Scale the height better
            const value = dataArray[i];
            const percent = value / 255;
            const barHeight = (canvas.height * 0.4) * percent;

            // Use the primary dynamic color
            // Get current hue from dynamic settings or default
            // Since we set CSS vars, let's use a nice gradient or hardcoded aesthetic match
            // A simple way is to use the same logic as the theme color, but here we can just use white/cyan
            const hue = 185; // Fixed cyan for consistency or read from logic if global

            // Create a gradient for the bar
            // Simulating glass/glow
            ctx.fillStyle = `hsla(${hue}, 100%, 70%, 0.8)`;

            // Draw stick from bottom
            const stickWidth = barWidth * 0.6; // Slightly thicker sticks
            ctx.fillRect(x + (barWidth - stickWidth) / 2, canvas.height - barHeight, stickWidth, barHeight);

            x += barWidth;
          }
        }
        renderFrame();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume();
      }
    });
  }

  // --- End of New Features ---

  let lastMouseTime = 0;
  document.addEventListener("mousemove", (e) => {
    const now = Date.now();
    if (now - lastMouseTime < 20) return; // Throttle to ~50fps
    lastMouseTime = now;

    const particles = document.querySelectorAll(".particle")
    particles.forEach((particle, index) => {
      const speed = (index + 1) * 0.5
      const x = (e.clientX * speed) / 100
      const y = (e.clientY * speed) / 100
      particle.style.transform = `translate(${x}px, ${y}px)`
    })
  })
})
