import http from 'k6/http';
import { check } from 'k6';

export const options = {
  scenarios: {
    load: { executor: 'constant-vus', vus: 50, duration: '30s' },
  },
};

export function setup() {
  const res = http.post(
    `${__ENV.BASE}/api/auth/login`,
    JSON.stringify({ email: __ENV.EMAIL, password: __ENV.PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  return { token: res.json('token') };}

export default function (data) {
  const res = http.get(`${__ENV.BASE}/api/flash-sale/active`, {
    headers: { Authorization: `Bearer ${data.token}` },
  });
  check(res, { 'status is 200': (r) => r.status === 200 });
}