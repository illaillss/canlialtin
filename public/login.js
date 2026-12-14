/* Yönetim girişi */

const form = document.getElementById("loginForm");
const username = document.getElementById("username");
const password = document.getElementById("password");
const togglePassword = document.getElementById("togglePassword");
const errorBox = document.getElementById("loginError");
const submit = document.getElementById("loginSubmit");

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function hideError() {
  errorBox.hidden = true;
  errorBox.textContent = "";
}

togglePassword.addEventListener("click", () => {
  const show = password.type === "password";
  password.type = show ? "text" : "password";
  togglePassword.textContent = show ? "Gizle" : "Göster";
  togglePassword.setAttribute("aria-label", show ? "Şifreyi gizle" : "Şifreyi göster");
  password.focus();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  hideError();

  if (!username.value.trim() || !password.value) {
    showError("Kullanıcı adı ve şifre gerekli.");
    return;
  }

  submit.disabled = true;
  submit.textContent = "Giriş yapılıyor…";

  try {
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: username.value,
        password: password.value,
      }),
    });

    if (res.ok) {
      window.location.replace("/admin");
      return;
    }

    if (res.status === 401) {
      showError("Kullanıcı adı veya şifre hatalı.");
    } else if (res.status === 429) {
      let data = {};
      try {
        data = await res.json();
      } catch {
        // Yanıt gövdesi okunamadı; genel mesaj gösterilecek.
      }
      showError(data.error || "Çok fazla hatalı deneme. Lütfen biraz bekleyin.");
    } else {
      showError("Giriş yapılamadı. Lütfen tekrar deneyin.");
    }

    password.value = "";
    password.focus();
  } catch {
    showError("Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.");
  } finally {
    submit.disabled = false;
    submit.textContent = "Giriş Yap";
  }
});

username.focus();
