import { expect, test as base } from '@playwright/test';

export { expect };

declare global {
  interface Window {
    reportCspViolation: (details: string) => Promise<void>;
  }
}

export const test = base.extend<{ browserChecks: undefined }>({
  browserChecks: [
    async ({ context, baseURL }, use) => {
      if (!baseURL) {
        throw new Error('Browser checks require a base URL');
      }
      const origin = new URL(baseURL).origin;
      const failures: string[] = [];

      context.on('request', (request) => {
        const url = new URL(request.url());
        if (
          url.origin !== origin &&
          url.protocol !== 'data:' &&
          url.protocol !== 'blob:'
        ) {
          failures.push(`External request ${url.href}`);
        }
      });
      context.on('weberror', (error) => {
        failures.push(`Page error ${error.error().message}`);
      });
      context.on('console', (message) => {
        if (message.type() === 'error') {
          failures.push(`Console error ${message.text()}`);
        }
      });

      await context.exposeFunction('reportCspViolation', (details: string) => {
        failures.push(`CSP violation ${details}`);
      });
      await context.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          void window.reportCspViolation(
            `${event.effectiveDirective} ${event.blockedURI}`,
          );
        });
      });

      await use(undefined);

      expect(failures).toEqual([]);
    },
    { auto: true },
  ],
});
