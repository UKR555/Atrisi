import { createAppServer } from './appHandler.js';

const PORT = Number(process.env.PORT) || 3456;
const server = createAppServer();

server.listen(PORT, '127.0.0.1', () => {
  console.log(`NextStep AI running at http://127.0.0.1:${PORT}`);
});
