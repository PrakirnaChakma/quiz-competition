"use strict";
mountTop();
$("#f").addEventListener("submit", async (e) => {
  e.preventDefault();
  const d = Object.fromEntries(new FormData(e.target));
  if (d.newPassword !== d.confirm) return toast("Passwords differ", "error");
  try {
    await api("admin", {
      action: "initialize",
      setupKey: d.setupKey,
      newPassword: d.newPassword,
    });
    toast("Saved. Redirecting...", "success");
    setTimeout(() => (location.href = "admin-dashboard.html"), 1200);
  } catch (err) {
    toast(err.message, "error");
  }
});
