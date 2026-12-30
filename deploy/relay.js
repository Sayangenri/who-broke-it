// The only door between the internet and the sealed server: it copies bytes, nothing else.
import { connect, createServer } from 'node:net';

const socket = process.env.WBI_SOCKET;
createServer((visitor) => {
  const inside = connect(socket);
  const close = () => { visitor.destroy(); inside.destroy(); };
  for (const s of [visitor, inside]) s.on('error', close).on('close', close);
  visitor.pipe(inside).pipe(visitor);
}).listen(Number(process.env.PORT ?? 8080), '0.0.0.0');
