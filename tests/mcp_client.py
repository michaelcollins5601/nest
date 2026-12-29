"""Shared SDK client for the disposable Python and Playwright services."""
import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
import sys
from tempfile import TemporaryDirectory

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client


@asynccontextmanager
async def chat(port, directory):
    server = StdioServerParameters(
        command=sys.executable,
        args=[str(Path(__file__).resolve().parents[1] / "mcp_server.py")],
        cwd=str(directory),
        env={"NEST_PORT": str(port), "HOME": str(directory),
             "NEST_DB_PATH": str(directory / "forbidden.db")},
    )
    async with stdio_client(server) as (reader, writer):
        async with ClientSession(reader, writer) as client:
            await client.initialize()
            yield client


async def call(client, tool, **arguments):
    result = await client.call_tool(tool, arguments)
    if result.isError:
        raise AssertionError(result.content)
    return result.structuredContent


async def main():
    port, tool, args = sys.argv[1:]
    with TemporaryDirectory() as tmp:
        async with chat(int(port), Path(tmp)) as client:
            print(json.dumps(await call(client, tool, **json.loads(args))))


if __name__ == "__main__":
    asyncio.run(main())
