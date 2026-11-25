'use strict';

const form = document.getElementById('server-form');
const submit = form.querySelector('button');
const status = document.getElementById('status');
const servers = document.getElementById('servers');

async function request(options, path = '/api/servers') {
  const response = await fetch(path, options);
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
    const button = document.createElement('button');
    const sample = document.createElement('div');
    button.type = 'button';
    button.textContent = 'Check live CPU and RAM';
    sample.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      sample.textContent = 'Sampling via SSH…';
      try {
        const metrics = await request({
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({ip: server.ip, port: server.port}),
        }, '/api/servers/metrics');
        const usage = Number.isFinite(metrics.cpu) && Number.isFinite(metrics.ram)
          ? ' · CPU ' + metrics.cpu + '% · RAM ' + metrics.ram + '%'
          : ' · CPU and RAM unavailable';
        sample.textContent = metrics.status + usage + ' · ' + new Date(metrics.sampled_at).toLocaleString();
      } catch (error) {
        sample.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
    item.append(document.createElement('br'), button, sample);
    if (data.bootstrap_enabled) {
      const setup = document.createElement('button');
      const progress = document.createElement('div');
      setup.type = 'button';
      setup.textContent = 'Prepare Ubuntu VPS with Docker';
      progress.setAttribute('role', 'status');
      setup.addEventListener('click', async () => {
        if (!window.confirm('Install Docker on ' + server.name + ' (' + server.ip + ')?')) return;
        setup.disabled = true;
        progress.textContent = 'Starting Docker setup…';
        try {
          const job = await request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ip: server.ip, port: server.port}),
          }, '/api/bootstrap');
          let state;
          do {
            state = await request(undefined, '/api/bootstrap/' + job.id);
            progress.textContent = state.message;
            if (state.status === 'running') await new Promise(resolve => setTimeout(resolve, 3000));
          } while (state.status === 'running');
        } catch (error) {
          progress.textContent = error.message;
        } finally {
          setup.disabled = false;
        }
      });
      item.append(setup, progress);
    }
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

const managedForm = document.getElementById('managed-form');
const managedStatus = document.getElementById('managed-status');
const managedList = document.getElementById('managed-list');
const managedSubmit = managedForm.querySelector('button');

function managedPost(path, data) {
  return request({
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data),
  }, path);
}

async function refreshManaged() {
  const data = await request(undefined, '/api/managed-servers');
  managedForm.elements.origin.replaceChildren(...data.origins.map(origin => new Option(origin, origin)));
  managedSubmit.disabled = !data.origins.length;
  managedList.replaceChildren(...data.servers.map(server => {
    const item = document.createElement('li');
    item.textContent = server.name + ' · ' + server.provider + ' · ' + server.role + ' · ' + server.origin;
    const button = document.createElement('button');
    const health = document.createElement('span');
    button.type = 'button';
    button.textContent = 'Check HTTPS health';
    health.setAttribute('role', 'status');
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        const data = await managedPost('/api/managed-servers/health', {origin: server.origin});
        health.textContent = ' ' + data.status;
      } catch (error) {
        health.textContent = ' ' + error.message;
      } finally {
        button.disabled = false;
      }
    });
    item.append(document.createElement('br'), button, health);
    return item;
  }));
  return data.origins.length;
}

managedForm.addEventListener('submit', async event => {
  event.preventDefault();
  managedSubmit.disabled = true;
  managedStatus.textContent = 'Checking HTTPS…';
  try {
    await managedPost('/api/managed-servers', Object.fromEntries(new FormData(managedForm)));
    managedStatus.textContent = 'Managed server registered.';
    await refreshManaged();
  } catch (error) {
    managedStatus.textContent = error.message;
    managedSubmit.disabled = false;
  }
});

refresh().then(async () => {
  submit.disabled = false;
  managedForm.elements.role.replaceChildren(...Array.from(form.elements.role.options, option => option.cloneNode(true)));
  if (!await refreshManaged()) managedStatus.textContent = 'No managed HTTPS origins have been enabled.';
}).catch(error => { status.textContent = error.message; });
