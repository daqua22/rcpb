"""Public, stable error hierarchy. Parsing never executes or fetches content."""


class RCPBError(ValueError):
    """Base for format, compatibility, model, and calculation failures."""


class ValidationError(RCPBError):
    """Invalid file structure or recipe semantics."""


class CompatibilityError(RCPBError):
    """The file requires unsupported semantics."""


class LimitError(RCPBError):
    """A configured resource limit was exceeded."""


class ConversionError(RCPBError):
    """Units cannot be converted with the available information."""
