from __future__ import annotations


class AppError(Exception):
    def __init__(self, message: str, status_code: int = 400, code: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code


class DomainValidationError(AppError):
    def __init__(self, message: str, code: str | None = "VALIDATION_ERROR") -> None:
        super().__init__(message, status_code=400, code=code)


class NotFoundError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=404, code="NOT_FOUND")


class CategoryInUseError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=409, code="CATEGORY_IN_USE")


class PaymentMethodInUseError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=409, code="PAYMENT_METHOD_IN_USE")


class DuplicateNameError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(message, status_code=409, code="DUPLICATE_NAME")


class AuthError(AppError):
    def __init__(self, message: str, status_code: int = 401, code: str = "UNAUTHORIZED") -> None:
        super().__init__(message, status_code=status_code, code=code)
