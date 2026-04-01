import { HttpException, HttpStatus } from '@nestjs/common';

export class DomainException extends HttpException {
  constructor(
    public readonly errorCode: string,
    message: string,
    status: HttpStatus,
  ) {
    super({ error: { code: errorCode, message } }, status);
  }
}

export class PromoNotFoundError extends DomainException {
  constructor(code: string) {
    super('PROMO_NOT_FOUND', `Promo code '${code}' does not exist.`, HttpStatus.NOT_FOUND);
  }
}

export class PromoExpiredError extends DomainException {
  constructor(code: string) {
    super('PROMO_EXPIRED', `Promo code '${code}' has expired.`, HttpStatus.UNPROCESSABLE_ENTITY);
  }
}

export class PromoLimitReachedError extends DomainException {
  constructor(code: string) {
    super(
      'PROMO_LIMIT_REACHED',
      `Promo code '${code}' has reached its activation limit.`,
      HttpStatus.UNPROCESSABLE_ENTITY,
    );
  }
}

export class PromoAlreadyActivatedError extends DomainException {
  constructor(code: string, email: string) {
    super(
      'PROMO_ALREADY_ACTIVATED',
      `Email '${email}' has already activated promo code '${code}'.`,
      HttpStatus.CONFLICT,
    );
  }
}

export class PromoDuplicateCodeError extends DomainException {
  constructor(code: string) {
    super(
      'PROMO_DUPLICATE_CODE',
      `Promo code '${code}' already exists.`,
      HttpStatus.CONFLICT,
    );
  }
}
