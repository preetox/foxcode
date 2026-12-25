function compareSemver(a, b) {
  const pa = String(a || "0.0.0").replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0)
  const pb = String(b || "0.0.0").replace(/^v/, "").split(".").map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1
    if ((pa[i] || 0) < (pb[i] || 0)) return -1
  }
  return 0
}

async function checkForUpdates(currentVersion) {
  try {
    const res = await fetch("https://api.github.com/repos/preetox/foxcode/releases/latest", {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "FOXCODE-Desktop",
      },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) {
      return { ok: false, updateAvailable: false, currentVersion, error: `GitHub returned HTTP ${res.status}.` }
    }
    const data = await res.json()
    const latest = String(data.tag_name || "").replace(/^v/, "")
    const updateAvailable = compareSemver(latest, currentVersion) > 0
    return {
      ok: true,
      currentVersion,
      latestVersion: latest,
      updateAvailable,
      releaseUrl: data.html_url || "https://github.com/preetox/foxcode/releases/latest",
      releaseNotes: String(data.body || "").slice(0, 600),
    }
  } catch (err) {
    return { ok: false, updateAvailable: false, currentVersion, error: err.message }
  }
}

module.exports = { checkForUpdates, compareSemver }
