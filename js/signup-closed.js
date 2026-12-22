// The form on /signup/ until the email list's service is online: it answers here and sends nothing (website.md, Email list).
document.querySelector('form[data-signup="closed"]').addEventListener("submit", event => {
    event.preventDefault();
    event.target.reset();
    document.getElementById("signup-status").textContent =
        "Sign-up isn’t open yet, so you’re not on the list and no email is coming. Your address wasn’t sent or saved. The beta link below works now.";
});
