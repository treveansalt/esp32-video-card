from pathlib import Path
Import("env")
home = Path.home().as_posix()
env.Append(CCFLAGS=["-fmacro-prefix-map=" + home + "=/build"])
