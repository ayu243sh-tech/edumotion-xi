import axios from "axios";

const RAW_BACKEND_URL = (process.env.REACT_APP_BACKEND_URL || "")
  .trim()
  .replace(/\/+$/, "");
const AUTO_PROD_BACKEND =
  typeof window !== "undefined" &&
  window.location.hostname === "edumotion-xi-9dcb.vercel.app"
    ? "https://edumotion-xi.onrender.com"
    : "";
const BACKEND_URL = RAW_BACKEND_URL || AUTO_PROD_BACKEND;
export const API = `${BACKEND_URL}/api`;

export const api = axios.create({
  baseURL: API,
  withCredentials: true,
  timeout: 20000,
});
