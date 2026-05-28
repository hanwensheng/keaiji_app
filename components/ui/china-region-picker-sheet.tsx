import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ScrollView } from 'react-native-actions-sheet';

import { CHINA_REGION_DATA } from '@/features/account/china-region-data';
import { useDesignScale } from '@/hooks/use-design-scale';

import { StandardBottomSheet } from './standard-bottom-sheet';

const ROOT_REGION_CODE = '086';
const DEFAULT_PROVINCE_CODE = '110000';
const DEFAULT_CITY_CODE = '110100';
const DEFAULT_DISTRICT_CODE = '110101';

type RegionNode = {
  code: string;
  name: string;
  parentCode: string;
};

export type ChinaRegionSelection = {
  provinceCode: string;
  cityCode: string;
  districtCode: string;
  provinceName: string;
  cityName: string;
  districtName: string;
  regionName: string;
};

type ChinaRegionPickerSheetProps = {
  visible: boolean;
  initialRegionName?: string;
  onClose: () => void;
  onConfirm: (payload: ChinaRegionSelection) => void;
};

type RegionIndex = {
  nodeByCode: Record<string, RegionNode>;
  childrenByParent: Record<string, RegionNode[]>;
};

function buildRegionIndex() {
  const nodeByCode: Record<string, RegionNode> = {};
  const childrenByParent: Record<string, RegionNode[]> = {};

  for (const [code, pair] of Object.entries(CHINA_REGION_DATA)) {
    const [name, parentCode] = pair;
    const node: RegionNode = {
      code,
      name,
      parentCode,
    };

    nodeByCode[code] = node;

    if (!childrenByParent[parentCode]) {
      childrenByParent[parentCode] = [];
    }

    childrenByParent[parentCode].push(node);
  }

  for (const key of Object.keys(childrenByParent)) {
    childrenByParent[key].sort((left, right) => left.code.localeCompare(right.code));
  }

  return {
    nodeByCode,
    childrenByParent,
  } satisfies RegionIndex;
}

function normalizeRegionNameTokens(regionName?: string) {
  if (!regionName) {
    return [];
  }

  return regionName
    .replace(/[，,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
}

function resolveInitialSelection(index: RegionIndex, initialRegionName?: string) {
  const provinces = index.childrenByParent[ROOT_REGION_CODE] ?? [];
  const tokens = normalizeRegionNameTokens(initialRegionName);
  const tokenProvince = tokens[0];
  const tokenCity = tokens[1];
  const tokenDistrict = tokens[2];

  const province =
    provinces.find((item) => item.name === tokenProvince) ??
    provinces.find((item) => item.code === DEFAULT_PROVINCE_CODE) ??
    provinces[0];
  const cities = province ? index.childrenByParent[province.code] ?? [] : [];
  const city =
    cities.find((item) => item.name === tokenCity) ??
    cities.find((item) => item.code === DEFAULT_CITY_CODE) ??
    cities[0];
  const districts = city ? index.childrenByParent[city.code] ?? [] : [];
  const district =
    districts.find((item) => item.name === tokenDistrict) ??
    districts.find((item) => item.code === DEFAULT_DISTRICT_CODE) ??
    districts[0];

  return {
    provinceCode: province?.code ?? '',
    cityCode: city?.code ?? '',
    districtCode: district?.code ?? '',
  };
}

function RegionColumn({
  title,
  data,
  selectedCode,
  onSelect,
}: {
  title: string;
  data: RegionNode[];
  selectedCode: string;
  onSelect: (code: string) => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <View style={{ flex: 1 }}>
      <Text
        style={{
          marginBottom: scaleSize(10),
          color: '#9A9A9A',
          fontSize: scaleSize(12),
          lineHeight: scaleSize(16),
          textAlign: 'center',
        }}>
        {title}
      </Text>

      <View
        style={{
          height: scaleSize(250),
          borderRadius: scaleSize(14),
          backgroundColor: '#F8F8F8',
          paddingVertical: scaleSize(6),
        }}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: scaleSize(6) }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          nestedScrollEnabled>
          {data.map((item) => {
            const selected = item.code === selectedCode;

            return (
              <Pressable
                key={item.code}
                onPress={() => onSelect(item.code)}
                style={{
                  marginHorizontal: scaleSize(8),
                  marginVertical: scaleSize(3),
                  borderRadius: scaleSize(10),
                  backgroundColor: selected ? '#15171E' : 'transparent',
                  paddingHorizontal: scaleSize(8),
                  paddingVertical: scaleSize(8),
                  alignItems: 'center',
                }}>
                <Text
                  numberOfLines={1}
                  style={{
                    color: selected ? '#FFFFFF' : '#2E2E2E',
                    fontSize: scaleSize(13),
                    lineHeight: scaleSize(18),
                    fontWeight: selected ? '600' : '400',
                  }}>
                  {item.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

/**
 * 现代 RN 兼容的中国省市区三级联动选择器。
 * 数据源来自 rn-china-region-picker 的地区数据文件。
 */
export function ChinaRegionPickerSheet({ visible, initialRegionName, onClose, onConfirm }: ChinaRegionPickerSheetProps) {
  const { scaleSize } = useDesignScale();
  const index = useMemo(() => buildRegionIndex(), []);
  const [provinceCode, setProvinceCode] = useState('');
  const [cityCode, setCityCode] = useState('');
  const [districtCode, setDistrictCode] = useState('');

  useEffect(() => {
    if (!visible) {
      return;
    }

    const selection = resolveInitialSelection(index, initialRegionName);
    setProvinceCode(selection.provinceCode);
    setCityCode(selection.cityCode);
    setDistrictCode(selection.districtCode);
  }, [index, initialRegionName, visible]);

  const provinces = useMemo(() => index.childrenByParent[ROOT_REGION_CODE] ?? [], [index]);
  const cities = useMemo(() => (provinceCode ? index.childrenByParent[provinceCode] ?? [] : []), [index, provinceCode]);
  const districts = useMemo(() => (cityCode ? index.childrenByParent[cityCode] ?? [] : []), [cityCode, index]);
  const provinceNode = provinceCode ? index.nodeByCode[provinceCode] : undefined;
  const cityNode = cityCode ? index.nodeByCode[cityCode] : undefined;
  const districtNode = districtCode ? index.nodeByCode[districtCode] : undefined;
  const canConfirm = Boolean(provinceNode && cityNode && districtNode);

  const handleSelectProvince = (nextProvinceCode: string) => {
    const nextCities = index.childrenByParent[nextProvinceCode] ?? [];
    const nextCity = nextCities[0];
    const nextDistricts = nextCity ? index.childrenByParent[nextCity.code] ?? [] : [];
    const nextDistrict = nextDistricts[0];

    setProvinceCode(nextProvinceCode);
    setCityCode(nextCity?.code ?? '');
    setDistrictCode(nextDistrict?.code ?? '');
  };

  const handleSelectCity = (nextCityCode: string) => {
    const nextDistricts = index.childrenByParent[nextCityCode] ?? [];
    const nextDistrict = nextDistricts[0];

    setCityCode(nextCityCode);
    setDistrictCode(nextDistrict?.code ?? '');
  };

  const handleConfirm = () => {
    if (!provinceNode || !cityNode || !districtNode) {
      return;
    }

    onConfirm({
      provinceCode: provinceNode.code,
      cityCode: cityNode.code,
      districtCode: districtNode.code,
      provinceName: provinceNode.name,
      cityName: cityNode.name,
      districtName: districtNode.name,
      regionName: [provinceNode.name, cityNode.name, districtNode.name].join(' '),
    });
  };

  return (
    <StandardBottomSheet
      visible={visible}
      onClose={onClose}
      title="请选择所在地区"
      description="请按顺序选择省、市、区（仅支持中文地区）"
      minHeight={scaleSize(430)}
      closeOnOverlayPress>
      <View style={{ width: '100%' }}>
        <View
          style={{
            flexDirection: 'row',
            gap: scaleSize(8),
          }}>
          <RegionColumn title="省" data={provinces} selectedCode={provinceCode} onSelect={handleSelectProvince} />
          <RegionColumn title="市" data={cities} selectedCode={cityCode} onSelect={handleSelectCity} />
          <RegionColumn title="区" data={districts} selectedCode={districtCode} onSelect={setDistrictCode} />
        </View>

        <View
          style={{
            marginTop: scaleSize(16),
            flexDirection: 'row',
            gap: scaleSize(10),
          }}>
          <Pressable
            onPress={onClose}
            style={{
              flex: 1,
              height: scaleSize(46),
              borderRadius: 999,
              borderWidth: 1,
              borderColor: '#D8D8D8',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#555555',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(14),
                fontWeight: '500',
              }}>
              取消
            </Text>
          </Pressable>

          <Pressable
            disabled={!canConfirm}
            onPress={handleConfirm}
            style={{
              flex: 1,
              height: scaleSize(46),
              borderRadius: 999,
              backgroundColor: canConfirm ? '#15171E' : '#C5C5C5',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              style={{
                color: '#FFFFFF',
                fontSize: scaleSize(14),
                lineHeight: scaleSize(14),
                fontWeight: '600',
              }}>
              确认
            </Text>
          </Pressable>
        </View>
      </View>
    </StandardBottomSheet>
  );
}
