/**
 * Tests for API error message parsing in src/api/client.ts.
 *
 * The backend returns two different 400 shapes:
 *  - app-level ErrorResponse:  { error, statusCode }
 *  - ASP.NET ValidationProblemDetails: { title, errors: { Field: ["msg"] } }
 *
 * The client must surface the real, actionable message for BOTH, rather than
 * the generic axios "request failed with status code 400".
 */
import {getErrorMessage, parseApiError} from '../src/api/client';

describe('getErrorMessage', () => {
  it('reads the app-level ErrorResponse .error field first', () => {
    const err = {
      isAxiosError: true,
      response: {status: 400, data: {error: 'Username unavailable', statusCode: 400}},
      message: 'Request failed with status code 400',
    };
    expect(getErrorMessage(err)).toBe('Username unavailable');
  });

  it('reads the ValidationProblemDetails errors dict (field: first message)', () => {
    const err = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          title: 'One or more validation errors occurred.',
          errors: {
            Username: ['Username can only contain lowercase letters, digits, underscore (_), and hyphen (-)'],
            Password: ['Password must contain at least one uppercase letter.'],
          },
        },
      },
      message: 'Request failed with status code 400',
    };
    expect(getErrorMessage(err)).toContain(
      'Username: Username can only contain lowercase letters',
    );
  });

  it('flattens only the first few validation fields to keep the message short', () => {
    const err = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          errors: {
            A: ['a error'],
            B: ['b error'],
            C: ['c error'],
            D: ['d error'],
          },
        },
      },
      message: 'Request failed with status code 400',
    };
    const msg = getErrorMessage(err);
    // At most 3 fields are flattened.
    expect(msg).toContain('A: a error');
    expect(msg).toContain('B: b error');
    expect(msg).toContain('C: c error');
    expect(msg).not.toContain('d error');
  });

  it('falls back to the axios message when there is no parseable error body', () => {
    const err = {
      isAxiosError: true,
      response: {status: 500, data: {}},
      message: 'Request failed with status code 500',
    };
    expect(getErrorMessage(err)).toBe('Request failed with status code 500');
  });

  it('handles a non-axios error', () => {
    const err = new Error('Network Error');
    expect(getErrorMessage(err as any)).toBe('Network Error');
  });
});

describe('parseApiError', () => {
  it('flattens ValidationProblemDetails errors into the message', () => {
    const err = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {errors: {Username: ['Username must be at least 3 characters']}},
      },
    };
    const parsed = parseApiError(err as any);
    expect(parsed.status).toBe(400);
    expect(parsed.message).toContain('Username must be at least 3 characters');
    expect(parsed.retryable).toBe(false);
  });
});
