const FONT_SCALING_COMPONENTS = new Set(['Text', 'TextInput']);
const FIXED_FONT_SCALING_PROPS = {
  allowFontScaling: false,
  maxFontSizeMultiplier: 1,
};

function hasReactNativeSource(source) {
  return source && source.value === 'react-native';
}

function createBooleanAttribute(t, name, value) {
  return t.jsxAttribute(
    t.jsxIdentifier(name),
    t.jsxExpressionContainer(t.booleanLiteral(value))
  );
}

function createNumericAttribute(t, name, value) {
  return t.jsxAttribute(
    t.jsxIdentifier(name),
    t.jsxExpressionContainer(t.numericLiteral(value))
  );
}

function removeAttribute(attributes, name) {
  return attributes.filter((attribute) => {
    return !(
      attribute.type === 'JSXAttribute' &&
      attribute.name.type === 'JSXIdentifier' &&
      attribute.name.name === name
    );
  });
}

module.exports = function disableFontScalingPlugin({ types: t }) {
  return {
    name: 'keaiji-disable-font-scaling',
    visitor: {
      Program: {
        enter(path, state) {
          state.fixedFontScalingNames = new Set();
        },
      },
      ImportDeclaration(path, state) {
        if (!hasReactNativeSource(path.node.source)) {
          return;
        }

        for (const specifier of path.node.specifiers) {
          if (
            specifier.type === 'ImportSpecifier' &&
            specifier.imported.type === 'Identifier' &&
            FONT_SCALING_COMPONENTS.has(specifier.imported.name)
          ) {
            state.fixedFontScalingNames.add(specifier.local.name);
          }
        }
      },
      JSXOpeningElement(path, state) {
        if (
          path.node.name.type !== 'JSXIdentifier' ||
          !state.fixedFontScalingNames.has(path.node.name.name)
        ) {
          return;
        }

        let attributes = removeAttribute(path.node.attributes, 'allowFontScaling');
        attributes = removeAttribute(attributes, 'maxFontSizeMultiplier');
        path.node.attributes = [
          ...attributes,
          createBooleanAttribute(t, 'allowFontScaling', FIXED_FONT_SCALING_PROPS.allowFontScaling),
          createNumericAttribute(t, 'maxFontSizeMultiplier', FIXED_FONT_SCALING_PROPS.maxFontSizeMultiplier),
        ];
      },
    },
  };
};
