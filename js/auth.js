const app = document.getElementById("app");
const authError = document.getElementById("authError");
const logout = document.getElementById("logout");

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Could not load ${src}`));
    document.body.append(script);
  });
}

async function start() {
  const response = await fetch("/auth/session", { credentials: "same-origin" });
  if (response.status === 401) {
    const next = location.pathname + location.search;
    location.replace(`/login.html?next=${encodeURIComponent(next)}`);
    return;
  }
  if (!response.ok) throw new Error("The login service is not configured. Please contact the site owner.");

  await loadScript("https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js");
  await loadScript("js/config.js");
  await loadScript("js/app.js");
  app.hidden = false;
  logout.hidden = false;
}

logout.addEventListener("click", async () => {
  logout.disabled = true;
  try {
    const response = await fetch("/auth/logout", {
      method: "POST",
      credentials: "same-origin"
    });
    if (!response.ok) throw new Error("Sign out failed. Please try again.");
    location.replace("/login.html");
  } catch (error) {
    authError.textContent = error.message;
    authError.hidden = false;
    logout.disabled = false;
  }
});

start().catch(error => {
  authError.textContent = error instanceof TypeError
    ? "Open the deployed Netlify site to sign in."
    : error.message || "Could not verify your sign-in. Please reload and try again.";
  authError.hidden = false;
});
