export function checkSupportive(files: string[]): boolean {
  const name =
    OS_PLATFORM === 'darwin'
      ? `osx-${OS_ARCH}`
      : OS_PLATFORM === 'win32'
        ? `win-${OS_ARCH}`
        : `${OS_PLATFORM}-${OS_ARCH}`;

  return !!files.find((file) => file.includes(name));
}

function isObject(obj: unknown): boolean {
  return obj !== null && typeof obj === 'object';
}

type Obj = Record<string, any>;
export function compareObject(obj1?: Obj, obj2?: Obj): boolean {
  if (obj1 === obj2) return true;
  if (obj1 == null || obj2 == null) return false;

  const keys1 = Object.keys(obj1);
  const keys2 = Object.keys(obj2);

  if (keys1.length !== keys2.length) return false;

  for (const key of keys1) {
    const val1 = obj1[key];
    const val2 = obj2[key];

    const areObjects = isObject(val1) && isObject(val2);
    if (
      (areObjects && !compareObject(val1, val2)) ||
      (!areObjects && val1 !== val2)
    ) {
      return false;
    }
  }

  return true;
}
