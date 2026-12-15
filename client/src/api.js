// Địa chỉ Apps Script (Web app). Có thể ghi đè bằng biến môi trường VITE_API_URL.
const URL = import.meta.env.VITE_API_URL ||
  'https://script.google.com/macros/s/AKfycbyA_iPE5z4qpqbWpGyv7NAMUy_zYzKWHTaBNmkgTjdFLWl8arm-s1X6nOfPa4opb8_G/exec';

export async function api(action, body = {}) {
  if (!URL) throw new Error('Chưa cấu hình VITE_API_URL (địa chỉ Apps Script).');
  // text/plain để trình duyệt không gửi bước kiểm tra CORS (Apps Script không hỗ trợ)
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, ...body }),
  });
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('Máy chủ không phản hồi đúng, vui lòng thử lại.');
  if (!out.ok) throw Object.assign(new Error(out.error || 'Có lỗi xảy ra'), { status: out.status });
  return out.data;
}

export const fmtTime = (ms) => {
  const s = Math.round(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
