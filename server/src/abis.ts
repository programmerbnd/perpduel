import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Abi } from 'viem';
import { SERVER_ROOT } from './config.js';

function load(name: string): Abi {
  return JSON.parse(readFileSync(resolve(SERVER_ROOT, '..', 'abi', `${name}.json`), 'utf8')) as Abi;
}

export const arenaAbi = load('Arena');
export const clansAbi = load('Clans');
export const scoreSourceAbi = load('AttestedScoreSource');
export const prizeVaultAbi = load('PrizeVault');
export const usdcAbi = load('MockUSDC');
