import axios from "axios";

const ORIGIN = process.env.REACT_APP_BACKEND_URL || window.location.origin;
export const API = `${ORIGIN}/api`;

const GUEST_KEY = "quitwell_guest_id";
const TOKEN_KEY = "quitwell_token";

function getGuestId() {
  let g = localStorage.getItem(GUEST_KEY);
  if (!g) {
    g = (crypto.randomUUID && crypto.randomUUID()) || Math.random().toString(36).slice(2);
    localStorage.setItem(GUEST_KEY, g);
  }
  return g;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(t) {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
}
export function getGuest() {
  return getGuestId();
}
export function clearGuestId() {
  localStorage.removeItem(GUEST_KEY);
}

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((cfg) => {
  const token = getToken();
  if (token) {
    cfg.headers.Authorization = `Bearer ${token}`;
  } else {
    cfg.headers["X-Guest-Id"] = getGuestId();
  }
  return cfg;
});
