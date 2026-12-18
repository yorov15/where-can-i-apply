"""Извлечение текста из PDF.

Половина государственных стипендий публикует настоящие требования не на
странице, а в PDF: Stipendium Hungaricum, MEXT и другие. Без чтения PDF
они недоступны конвейеру целиком.

pypdf с поддержкой AES используется только в tools/: сайт остаётся
без зависимостей, потому что PDF читается при
сборке данных, а не у пользователя в браузере.
"""

import io
import re

from pypdf import PdfReader
from pypdf.errors import DependencyError, FileNotDecryptedError, PdfReadError

from tools.snapshot import normalize

# Перенос слова: дефис на конце строки, дальше перевод строки. В PDF это
# верстка, а не часть слова, и без склейки цитата «requirements» не
# нашлась бы — в тексте лежало бы «require- ments».
_HYPHEN_BREAK = re.compile(r"-\s*\n\s*")
_UNSUPPORTED_ENCRYPTION = re.compile(r"^(?:only Standard PDF encryption handler|/SubFilter NOT supported|"
                                    r"Encryption V=|(?:StmF|StrF|EFF) Method)\b", re.IGNORECASE)


def pdf_to_text(data: bytes) -> str:
    try:
        reader = PdfReader(io.BytesIO(data))
        pages = [page.extract_text() or "" for page in reader.pages]
    except DependencyError as error:
        # Не считаем отсутствие криптопровайдера исчезновением текста.
        raise ValueError("Не удалось прочитать PDF: нет поддержки AES (установи зависимости)") from error
    except FileNotDecryptedError as error:
        raise ValueError("Не удалось прочитать PDF: требуется пароль") from error
    except NotImplementedError as error:
        if not _UNSUPPORTED_ENCRYPTION.match(str(error)):
            raise
        raise ValueError(f"Не удалось прочитать PDF: неподдерживаемое шифрование ({error})") from error
    except (PdfReadError, OSError, ValueError, KeyError) as error:
        raise ValueError(f"Не удалось прочитать PDF: {error}") from error

    if not pages:
        raise ValueError("Не удалось прочитать PDF: в файле нет страниц")

    text = "\n".join(pages)
    text = _HYPHEN_BREAK.sub("", text)
    return normalize(text)
