import { describe, expect, it } from 'vitest';
import { recoverTypedDataAddress } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  buildAsterParamString,
  nextAsterNonce,
  signAsterParams,
} from '@/asterApi';

/**
 * Official demo credentials from Aster futures V3 general-info docs
 * (https://asterdex.github.io/aster-api-website/futures-v3/general-info/).
 * privateKey corresponds to signer.
 */
const DEMO_USER = '0x63DD5aCC6b1aa0f563956C0e534DD30B6dcF7C4e';
const DEMO_SIGNER = '0x21cF8Ae13Bb72632562c6Fff438652Ba1a151bb0';
const DEMO_PK = '0x4fd0a42218f3eae43a6ce26d22544e986139a01e5b34a62db53757ffca81bae1';

const ASTER_DOMAIN = {
  name: 'AsterSignTransaction',
  version: '1',
  chainId: 1666,
  verifyingContract: '0x0000000000000000000000000000000000000000' as const,
} as const;

const ASTER_TYPES = {
  Message: [{ name: 'msg', type: 'string' }],
} as const;

describe('Aster V3 EIP-712 signing', () => {
  it('demo private key derives to documented signer', () => {
    const account = privateKeyToAccount(DEMO_PK);
    expect(account.address.toLowerCase()).toBe(DEMO_SIGNER.toLowerCase());
  });

  it('nextAsterNonce matches demo scale (seconds * 1e6), not Date.now()*1e6', () => {
    const fixedMs = 1_748_310_859_508; // ~ docs example era
    const nonce = nextAsterNonce(fixedMs);
    const sec = Math.floor(fixedMs / 1000);
    expect(BigInt(nonce)).toBeGreaterThanOrEqual(BigInt(sec * 1_000_000));
    expect(BigInt(nonce)).toBeLessThan(BigInt((sec + 1) * 1_000_000));
    // Wrong old formula was ~19 digits; correct is ~16.
    expect(nonce.length).toBeGreaterThanOrEqual(15);
    expect(nonce.length).toBeLessThanOrEqual(17);
    expect(BigInt(nonce)).toBeLessThan(BigInt(fixedMs) * 1_000_000n);
  });

  it('buildAsterParamString is ASCII-sorted key=value (docs: msg == final qs without signature)', () => {
    const msg = buildAsterParamString({
      user: DEMO_USER.toLowerCase(),
      signer: DEMO_SIGNER.toLowerCase(),
      nonce: '1748310859000000',
    });
    expect(msg).toBe(
      `nonce=1748310859000000&signer=${DEMO_SIGNER.toLowerCase()}&user=${DEMO_USER.toLowerCase()}`,
    );
  });

  it('signAsterParams: recovered address is signer; msg equals param string', async () => {
    const params = {
      nonce: '1748310859000000',
      signer: DEMO_SIGNER.toLowerCase(),
      user: DEMO_USER.toLowerCase(),
    };
    const { msg, signature, signerAddress } = await signAsterParams(params, DEMO_PK);
    expect(msg).toBe(buildAsterParamString(params));
    expect(signerAddress.toLowerCase()).toBe(DEMO_SIGNER.toLowerCase());
    expect(signature.startsWith('0x')).toBe(true);

    const recovered = await recoverTypedDataAddress({
      domain: ASTER_DOMAIN,
      types: ASTER_TYPES,
      primaryType: 'Message',
      message: { msg },
      signature: signature as `0x${string}`,
    });
    expect(recovered.toLowerCase()).toBe(DEMO_SIGNER.toLowerCase());
  });
});
