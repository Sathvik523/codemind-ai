// Language settings and example programs (each has a deliberate bug to find).
export const LANGUAGES = {
  python: {
    label: 'Python',
    file: 'main.py',
    monaco: 'python',
    extensions: ['.py'],
    example: `def average(scores):
    total = 0
    for i in range(len(scores) + 1):
        total += scores[i]
    return total / len(scores)

n = int(input())
scores = list(map(int, input().split()))
print("Average:", round(average(scores), 2))
`,
    exampleInput: '4\n70 85 90 65\n',
  },
  java: {
    label: 'Java',
    file: 'Main.java',
    monaco: 'java',
    extensions: ['.java'],
    example: `import java.util.Scanner;

public class Main {
    static int maxValue(int[] values) {
        int max = 0;
        for (int i = 1; i <= values.length; i++) {
            if (values[i] > max) max = values[i];
        }
        return max;
    }

    public static void main(String[] args) {
        Scanner in = new Scanner(System.in);
        int n = in.nextInt();
        int[] values = new int[n];
        for (int i = 0; i < n; i++) values[i] = in.nextInt();
        System.out.println("Max: " + maxValue(values));
    }
}
`,
    exampleInput: '5\n-3 -8 -1 -9 -4\n',
  },
  c: {
    label: 'C',
    file: 'main.c',
    monaco: 'c',
    extensions: ['.c', '.h'],
    example: `#include <stdio.h>

int sum_digits(int n) {
    int sum = 0;
    while (n > 0) {
        sum += n % 10;
        n = n / 10;
    }
    return sum
}

int main(void) {
    int n;
    scanf("%d", &n);
    printf("Sum of digits: %d\\n", sum_digits(n));
    return 0;
}
`,
    exampleInput: '-472\n',
  },
}

export const LANGUAGE_KEYS = Object.keys(LANGUAGES)

export function languageFromFilename(name) {
  const lower = name.toLowerCase()
  return LANGUAGE_KEYS.find((key) => LANGUAGES[key].extensions.some((ext) => lower.endsWith(ext))) || null
}
