const form = document.getElementById("loginForm");
const status = document.getElementById("loginStatus");
const submit = form.querySelector('button[type="submit"]');

function destination() {
  const next = new URLSearchParams(location.search).get("next") || "/index.html";
  if (!next.startsWith("/") || next.startsWith("//") || next === "/") return "/index.html";
  return next;
}

fetch("/auth/session", { credentials: "same-origin" })
  .then(async response => {
    if (!response.ok && response.status !== 401) {
      const result = await response.json();
      status.textContent = result.error || "The login service is not configured. Please contact the site owner.";
    }
  })
  .catch(() => {
    status.textContent = "Open the deployed Netlify site to sign in.";
  });

form.addEventListener("submit", async event => {
  event.preventDefault();
  status.textContent = "";
  submit.disabled = true;
  try {
    const response = await fetch("/auth/login", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: form.elements.username.value,
        password: form.elements.password.value
      })
    });
    const result = await response.json();
    if (!response.ok) {
      status.textContent = result.error || "Sign-in failed. Please try again.";
      return;
    }
    const session = await fetch("/auth/session?verify=1", {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!session.ok) {
      const sessionResult = await session.json();
      status.textContent = sessionResult.error || "Sign-in was accepted, but the session was not saved. Please try again.";
      return;
    }
    window.alert("Login successful. Opening your albums.");
    location.replace(destination());
  } catch {
    status.textContent = "Could not reach the login service. Check your connection and try again.";
  } finally {
    submit.disabled = false;
  }
});
