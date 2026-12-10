"""RoutedPi: run Pi with the virtual model `routed/auto` inside the task container.

Skeleton mirroring the reference build's shape: a SafePi subclass that
- parses the virtual model name `routed/auto`,
- resolves BOTH providers' credentials into the routed connection (the virtual
  model has no credential of its own),
- uploads plugin/src + policy/ + prices/ into the container, npm-ci's them,
- starts Pi with `--extension <remote>/plugin/src/index.ts`.

TODO (routed_pi): pin the Harbor + agent-adapter versions, import the real
SafePi/BaseEnvironment from the pinned packages (import paths land with the
pinned versions), and record both versions in README.md.
"""

import os
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
REMOTE_ROOT = "/tmp/routed-harness"
EXTENSION = f"{REMOTE_ROOT}/plugin/src/index.ts"
PACKAGE_FILES = ("plugin/package.json", "plugin/tsconfig.json")
SOURCE_DIRS = ("plugin/src", "policy", "prices")


def routed_provider_keys(engine: str = None) -> list[str]:
    """The env var names whose values the routed connection needs, per engine."""
    engine = engine or os.environ.get("ROUTED_ENGINE", "rules")
    keys = []
    if os.environ.get("GEMINI_API_KEY"):
        keys.append("GEMINI_API_KEY")
    if os.environ.get("OPENROUTER_API_KEY"):
        keys.append("OPENROUTER_API_KEY")
    if os.environ.get("ZAI_API_KEY"):
        keys.append("ZAI_API_KEY")
    return keys


class RoutedPi:  # TODO: subclass SafePi from the pinned Harbor agent adapter
    """Run Pi with the virtual model `routed/auto` inside the task container."""

    def _parse_model_name(self, model_name: str):
        # Harbor only strips prefixes for providers it already knows about.
        if model_name == "routed/auto":
            return "routed", "auto"
        raise NotImplementedError("wire to super()._parse_model_name with the pinned adapter")

    def build_cli_flags(self) -> str:
        # TODO: f"{super().build_cli_flags()} --extension {shlex.quote(EXTENSION)}"
        raise NotImplementedError

    async def install(self, environment) -> None:
        """Upload the plugin sources and npm ci them in the container."""
        raise NotImplementedError("wire to environment.upload_dir / upload_file with the pinned adapter")
