// Standalone entry (dev + build). The platform host will generate this file; do not put game logic here.
import { mountGame } from '@games-sandbox/sdk';
import blueprint from '../blueprint.json';
import game from './game.ts';

void mountGame(game, { container: document.getElementById('game')!, blueprint });
