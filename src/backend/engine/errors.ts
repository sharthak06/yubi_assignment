export interface FieldIssue {
  path: string;
  message: string;
}

/** Base for every error the domain or service raises on purpose. Anything else is a bug. */
export class DomainError extends Error {
  readonly code: string;
  readonly details: FieldIssue[];
  constructor(code: string, message: string, details: FieldIssue[] = []) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.details = details;
  }
}

export class ValidationError extends DomainError {
  constructor(details: FieldIssue[], message = "Input validation failed") {
    super("VALIDATION_ERROR", message, details);
  }
  static field(path: string, message: string): ValidationError {
    return new ValidationError([{ path, message }]);
  }
}

export class NotFoundError extends DomainError {
  constructor(message: string) {
    super("BOND_NOT_FOUND", message);
  }
}

export class NoSolutionError extends DomainError {
  constructor(message: string) {
    super("NO_SOLUTION", message);
  }
}
