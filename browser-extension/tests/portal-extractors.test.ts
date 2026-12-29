import { describe, expect, it } from 'vitest';
import { extractPortalTripsFromDocument } from '../src/portal-extractors.js';

describe('extractPortalTripsFromDocument', () => {
  it('extracts QLD contactless / Go Card table rows accurately', () => {
    document.body.innerHTML = `
      <table>
        <tbody>
          <tr>
            <td>2026-12-20</td>
            <td>08:15 AM</td>
            <td>South Brisbane Station</td>
            <td>08:42 AM</td>
            <td>Central Station</td>
            <td>$0.50</td>
          </tr>
          <tr>
            <td>2026-12-21</td>
            <td>17:45 PM</td>
            <td>Central Station</td>
            <td>Unknown</td>
            <td>Failed to touch Off</td>
            <td>$2.50</td>
          </tr>
        </tbody>
      </table>
    `;

    const rows = extractPortalTripsFromDocument(document);
    expect(rows).toHaveLength(2);
    expect(rows[0].date).toBe('2026-12-20');
    expect(rows[0].from).toBe('South Brisbane Station');
    expect(rows[0].fare).toBe('$0.50');
    expect(rows[1].fare).toBe('$2.50');
  });

  it('strictly ignores rows containing password or credit card inputs', () => {
    document.body.innerHTML = `
      <table>
        <tbody>
          <tr>
            <td>2026-12-21</td>
            <td><input type="password" value="secret" /></td>
            <td>$2.50</td>
          </tr>
          <tr>
            <td>2026-12-21</td>
            <td><input autocomplete="cc-number" value="4111111111111111" /></td>
            <td>$2.50</td>
          </tr>
        </tbody>
      </table>
    `;

    const rows = extractPortalTripsFromDocument(document);
    expect(rows).toHaveLength(0);
  });
});
