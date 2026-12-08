import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('returns the shared health response shape', () => {
    expect(new HealthController().getHealth()).toEqual({ status: 'ok' });
  });
});
