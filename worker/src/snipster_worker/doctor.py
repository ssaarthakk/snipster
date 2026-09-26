# The ML libraries here ship without type stubs, and CI does not install them (optional `ml` group),
# so this thin wrapper is checked in basic mode.
# pyright: basic, reportMissingImports=false, reportMissingModuleSource=false
"""Startup check: the ML environment imports and sees the GPU."""


def doctor() -> dict[str, object]:
    import torch

    cuda = torch.cuda.is_available()
    return {
        "torch": torch.__version__,
        "cuda": cuda,
        "gpu": torch.cuda.get_device_name(0) if cuda else None,
    }
