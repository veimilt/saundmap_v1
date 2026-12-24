import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setupAuthForm } from "../auth-form.js";

test("both auth forms place the submit action before the mode link", function() {
  const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  for (const id of ["auth-form", "upload-auth-form"]) {
    const form = html.match(new RegExp(`<form id="${id}">([\\s\\S]*?)</form>`));
    assert.ok(form, `${id} exists`);
    assert.match(form[1], /<button type="submit"[^>]*data-auth-submit[^>]*>Sign in<\/button>\s*<button type="button"[^>]*data-auth-toggle[^>]*>Create account<\/button>/);
  }
});

test("auth forms switch modes, submit the selected action, and reset to sign in", function() {
  for (const titles of [
    { login: "Sign in", register: "Create account" },
    { login: "Sign in to publish", register: "Create an account to publish" }
  ]) {
    const form = new EventTarget();
    const toggle = new EventTarget();
    const classes = new Set();
    const submit = {
      textContent: "Sign in",
      dataset: { authAction: "login" },
      classList: {
        toggle(name, enabled) {
          if (enabled) classes.add(name);
          else classes.delete(name);
        }
      }
    };
    const password = { autocomplete: "current-password", value: "kept while switching" };
    const heading = { textContent: titles.login };
    const feedback = { textContent: "Previous error" };
    const calls = [];
    form.querySelector = selector => selector === "[data-auth-toggle]" ? toggle : submit;
    form.elements = { namedItem: () => password };

    setupAuthForm(form, heading, feedback, titles, (...args) => calls.push(args));
    toggle.dispatchEvent(new Event("click"));

    assert.equal(heading.textContent, titles.register);
    assert.equal(toggle.textContent, "Back to sign in");
    assert.equal(submit.textContent, "Create account");
    assert.equal(submit.dataset.authAction, "register");
    assert.ok(classes.has("auth-register"));
    assert.equal(password.autocomplete, "new-password");
    assert.equal(password.value, "kept while switching");
    assert.equal(feedback.textContent, "");

    const registerSubmit = new Event("submit", { cancelable: true });
    form.dispatchEvent(registerSubmit);
    assert.ok(registerSubmit.defaultPrevented);
    assert.deepEqual(calls[0], ["register", form, feedback]);

    toggle.dispatchEvent(new Event("click"));
    assert.equal(heading.textContent, titles.login);
    assert.equal(toggle.textContent, "Create account");
    assert.equal(submit.textContent, "Sign in");
    assert.equal(submit.dataset.authAction, "login");
    assert.ok(!classes.has("auth-register"));
    assert.equal(password.autocomplete, "current-password");
    form.dispatchEvent(new Event("submit", { cancelable: true }));
    assert.deepEqual(calls[1], ["login", form, feedback]);

    toggle.dispatchEvent(new Event("click"));
    form.dispatchEvent(new Event("reset", { cancelable: true }));
    assert.equal(heading.textContent, titles.login);
    assert.equal(submit.dataset.authAction, "login");
    assert.equal(password.autocomplete, "current-password");
  }
});
