export function setupAuthForm(form, heading, feedback, titles, authenticate) {
  const toggle = form.querySelector("[data-auth-toggle]");
  const submit = form.querySelector("[data-auth-submit]");
  const password = form.elements.namedItem("password");

  function setMode(action) {
    const registering = action === "register";
    heading.textContent = titles[action];
    toggle.textContent = registering ? "Back to sign in" : "Create account";
    submit.textContent = registering ? "Create account" : "Sign in";
    submit.dataset.authAction = action;
    submit.classList.toggle("auth-register", registering);
    password.autocomplete = registering ? "new-password" : "current-password";
    feedback.textContent = "";
  }

  toggle.addEventListener("click", function() {
    setMode(submit.dataset.authAction === "login" ? "register" : "login");
  });

  form.addEventListener("submit", function(event) {
    event.preventDefault();
    void authenticate(submit.dataset.authAction, form, feedback);
  });

  form.addEventListener("reset", function(event) {
    if (!event.defaultPrevented) setMode("login");
  });
}
