const retry = document.getElementById('retry');
const message = document.getElementById('message');
function online() {
  message.textContent = 'Parece que volvió la conexión. Vuelve a intentar el acceso.';
}
window.addEventListener('online', online);
retry.addEventListener('click', () => {
  if (navigator.onLine) location.replace('/atender');
  else message.textContent = 'Todavía sin conexión. Comprueba el wifi o los datos móviles.';
});
const port = new MessageChannel();
port.port1.onmessage = ({data}) => {
  if (data && location.pathname !== '/avatar-lab') document.getElementById('lab').hidden = false;
  port.port1.close();
};
navigator.serviceWorker?.controller?.postMessage('lab-available', [port.port2]);
