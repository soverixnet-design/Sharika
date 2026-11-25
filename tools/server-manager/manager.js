'use strict';

const form = document.getElementById('server-form');
const submit = form.querySelector('button');
const status = document.getElementById('status');
const servers = document.getElementById('servers');

async function request(options) {
  const response = await fetch('/api/servers', options);
  const body = await response.json();
  if (!response.ok) throw new Error(body.error || 'Server Manager request failed.');
  return body;
}

async function refresh() {
  const data = await request();
  document.getElementById('total').textContent = '(' + data.servers.length + ')';
  document.getElementById('public-key').value = data.public_key;
  const selected = form.elements.role.value;
  form.elements.role.replaceChildren(...data.roles.map(role => new Option(role, role)));
  if (data.roles.includes(selected)) form.elements.role.value = selected;
  servers.replaceChildren(...data.servers.map(server => {
    const item = document.createElement('li');
    item.textContent = server.name + ' · ' + server.provider + ' · ' + server.role +
      ' · ' + server.ip + ' (SSH port ' + server.port + ')' +
      ' · SSH verified ' + server.checked_at + ' UTC';
    return item;
  }));
  if (!data.servers.length) {
    const item = document.createElement('li');
    item.textContent = 'No servers registered.';
    servers.append(item);
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  submit.disabled = true;
  status.textContent = 'Checking the SSH connection…';
  const payload = Object.fromEntries(new FormData(form));
  payload.port = Number(payload.port);
  try {
    const result = await request({
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
    });
    status.textContent = result.message;
    form.reset();
    try {
      await refresh();
    } catch {
      status.textContent += ' Reload the page to refresh the inventory.';
    }
  } catch (error) {
    status.textContent = error.message;
  } finally {
    submit.disabled = false;
  }
});

refresh().then(() => { submit.disabled = false; }).catch(error => { status.textContent = error.message; });
