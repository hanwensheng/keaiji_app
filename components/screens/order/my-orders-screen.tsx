import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { MinePageShell } from '@/components/mine';
import {
  getOrderStatusLabel,
  OrderActionButton,
  OrderCountdownActionButton,
  OrderPaymentCountdownButton,
  OrderSheetButton,
  OrderSheetContainer,
  OrderSheetDualActions,
  OrderPaymentRow,
  OrderProductHeader,
  OrderSectionCard,
  OrderSelectionRow,
  OrderStatusTabs,
  useCountdownLabel,
} from '@/components/order';
import type { OrderRecord, OrderTabKey } from '@/features/order';
import {
  canDeleteOrderByStatus,
  getDisplayOrderStatus,
  getOrderTabForStatus,
  getPaymentConfirmedMessage,
  isPaymentConfirmedOrderStatus,
  isPendingPaymentOrderError,
  useOrderStatusClock,
  useOrders,
} from '@/features/order';
import { useDesignScale } from '@/hooks/use-design-scale';
import { useSafeRouterBack } from '@/hooks/use-safe-router-back';
import { useTransientToast } from '@/hooks/use-transient-toast';

const ORDER_EMPTY_STATE_SVG = `
<svg width="137" height="137" viewBox="0 0 137 137" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M12.6568 66.3816C10.6844 66.3816 8.98783 68.6866 8.98783 70.9952C8.98783 73.3038 11.1987 75.3841 15.0641 75.3841C16.4664 75.3841 18.0835 77.8754 18.0835 79.9227C18.0835 81.9692 16.312 84.7035 14.4894 84.7035H5.6094C1.69196 84.7035 0 86.6485 0 89.1865C0 91.7244 1.07529 93.9581 5.63681 93.9581H49.3107L37.1965 66.3816H12.6577H12.6568ZM124.656 79.0019C125.96 79.0019 127.082 77.478 127.082 75.9496C127.082 74.4211 125.619 73.0471 123.058 73.0471C122.122 73.0471 121.062 71.4017 121.062 70.046C121.062 68.6911 122.24 66.8868 123.436 66.8868H129.298C131.905 66.8868 133.037 65.6014 133.037 63.9232C133.037 62.2449 132.326 60.7686 129.298 60.7686H101.931L102.632 78.9973L124.656 79.0019Z" fill="#F5F5F5"/>
<path d="M54.9201 119.433H31.3159C31.0679 119.433 30.83 119.334 30.6547 119.159C30.4793 118.983 30.3808 118.746 30.3808 118.498C30.3808 118.25 30.4793 118.012 30.6547 117.836C30.83 117.661 31.0679 117.563 31.3159 117.563H54.9201C55.0429 117.563 55.1644 117.587 55.2779 117.634C55.3913 117.681 55.4943 117.749 55.5812 117.836C55.668 117.923 55.7368 118.026 55.7838 118.139C55.8308 118.253 55.855 118.374 55.855 118.497C55.855 118.62 55.8308 118.741 55.7838 118.855C55.7368 118.968 55.668 119.071 55.5812 119.158C55.4943 119.245 55.3913 119.314 55.2779 119.361C55.1644 119.408 55.0429 119.432 54.9201 119.432V119.433ZM33.6528 114.758H11.6848C11.4369 114.758 11.1992 114.659 11.0239 114.484C10.8486 114.309 10.7502 114.071 10.7502 113.823C10.7502 113.575 10.8486 113.338 11.0239 113.162C11.1992 112.987 11.4369 112.889 11.6848 112.889H33.6528C33.9007 112.889 34.1384 112.987 34.3137 113.162C34.4889 113.338 34.5874 113.575 34.5874 113.823C34.5874 114.071 34.4889 114.309 34.3137 114.484C34.1384 114.659 33.9007 114.758 33.6528 114.758ZM25.7074 119.432H22.4349C22.1871 119.432 21.9494 119.333 21.7742 119.158C21.599 118.983 21.5006 118.745 21.5006 118.497C21.5006 118.249 21.599 118.012 21.7742 117.836C21.9494 117.661 22.1871 117.563 22.4349 117.563H25.7074C25.8301 117.563 25.9517 117.587 26.0651 117.634C26.1785 117.681 26.2816 117.749 26.3684 117.836C26.4552 117.923 26.5241 118.026 26.5711 118.139C26.6181 118.253 26.6423 118.374 26.6423 118.497C26.6423 118.62 26.6181 118.741 26.5711 118.855C26.5241 118.968 26.4552 119.071 26.3684 119.158C26.2816 119.245 26.1785 119.314 26.0651 119.361C25.9517 119.408 25.8301 119.432 25.7074 119.432ZM17.761 119.432H13.0871C12.8393 119.432 12.6017 119.333 12.4265 119.158C12.2513 118.983 12.1528 118.745 12.1528 118.497C12.1528 118.249 12.2513 118.012 12.4265 117.836C12.6017 117.661 12.8393 117.563 13.0871 117.563H17.761C17.8838 117.563 18.0053 117.587 18.1188 117.634C18.2322 117.681 18.3353 117.749 18.4221 117.836C18.5089 117.923 18.5778 118.026 18.6247 118.139C18.6717 118.253 18.6959 118.374 18.6959 118.497C18.6959 118.62 18.6717 118.741 18.6247 118.855C18.5778 118.968 18.5089 119.071 18.4221 119.158C18.3353 119.245 18.2322 119.314 18.1188 119.361C18.0053 119.408 17.8838 119.432 17.761 119.432ZM8.41323 119.432H3.73934C3.49152 119.432 3.25389 119.333 3.07868 119.158C2.90348 118.983 2.80505 118.745 2.80505 118.497C2.80505 118.249 2.90348 118.012 3.07868 117.836C3.25389 117.661 3.49152 117.563 3.73934 117.563H8.41323C8.53599 117.563 8.65756 117.587 8.77098 117.634C8.88441 117.681 8.98747 117.749 9.07429 117.836C9.16111 117.923 9.22998 118.026 9.27697 118.139C9.32395 118.253 9.34814 118.374 9.34814 118.497C9.34814 118.62 9.32395 118.741 9.27697 118.855C9.22998 118.968 9.16111 119.071 9.07429 119.158C8.98747 119.245 8.88441 119.314 8.77098 119.361C8.65756 119.408 8.53599 119.432 8.41323 119.432ZM132.041 114.758H104.931C104.684 114.758 104.446 114.659 104.271 114.484C104.095 114.309 103.997 114.071 103.997 113.823C103.997 113.575 104.095 113.338 104.271 113.162C104.446 112.987 104.684 112.889 104.931 112.889H132.041C132.289 112.889 132.527 112.987 132.702 113.162C132.877 113.338 132.976 113.575 132.976 113.823C132.976 114.071 132.877 114.309 132.702 114.484C132.527 114.659 132.289 114.758 132.041 114.758ZM136.014 119.432H131.849C131.601 119.432 131.364 119.333 131.189 119.158C131.013 118.983 130.915 118.745 130.915 118.497C130.915 118.249 131.013 118.012 131.189 117.836C131.364 117.661 131.601 117.563 131.849 117.563H136.014C136.262 117.563 136.5 117.661 136.675 117.836C136.85 118.012 136.949 118.249 136.949 118.497C136.949 118.745 136.85 118.983 136.675 119.158C136.5 119.333 136.262 119.432 136.014 119.432ZM127.175 119.432H122.502C122.254 119.432 122.016 119.333 121.841 119.158C121.666 118.983 121.567 118.745 121.567 118.497C121.567 118.249 121.666 118.012 121.841 117.836C122.016 117.661 122.254 117.563 122.502 117.563H127.175C127.298 117.563 127.42 117.587 127.533 117.634C127.647 117.681 127.75 117.749 127.836 117.836C127.923 117.923 127.992 118.026 128.039 118.139C128.086 118.253 128.11 118.374 128.11 118.497C128.11 118.62 128.086 118.741 128.039 118.855C127.992 118.968 127.923 119.071 127.836 119.158C127.75 119.245 127.647 119.314 127.533 119.361C127.42 119.408 127.298 119.432 127.175 119.432ZM117.828 119.432H113.154C112.906 119.432 112.668 119.333 112.493 119.158C112.318 118.983 112.219 118.745 112.219 118.497C112.219 118.249 112.318 118.012 112.493 117.836C112.668 117.661 112.906 117.563 113.154 117.563H117.828C117.95 117.563 118.072 117.587 118.185 117.634C118.299 117.681 118.402 117.749 118.489 117.836C118.575 117.923 118.644 118.026 118.691 118.139C118.738 118.253 118.763 118.374 118.763 118.497C118.763 118.62 118.738 118.741 118.691 118.855C118.644 118.968 118.575 119.071 118.489 119.158C118.402 119.245 118.299 119.314 118.185 119.361C118.072 119.408 117.95 119.432 117.828 119.432ZM106.862 119.432H90.9107C90.6629 119.432 90.4253 119.333 90.25 119.158C90.0748 118.983 89.9764 118.745 89.9764 118.497C89.9764 118.249 90.0748 118.012 90.25 117.836C90.4253 117.661 90.6629 117.563 90.9107 117.563H106.863C106.986 117.563 107.107 117.587 107.221 117.634C107.334 117.681 107.437 117.749 107.524 117.836C107.611 117.923 107.68 118.026 107.727 118.139C107.773 118.253 107.798 118.374 107.798 118.497C107.798 118.62 107.773 118.741 107.727 118.855C107.68 118.968 107.611 119.071 107.524 119.158C107.437 119.245 107.334 119.314 107.221 119.361C107.107 119.408 106.986 119.432 106.863 119.432H106.862Z" fill="#D1D1D1"/>
<path d="M30.5027 64.3115L35.0551 110.949L71.6148 118.605V73.6876L30.5027 64.3115Z" fill="white"/>
<path d="M72.5312 119.759L34.1671 111.719L29.4467 63.1094L72.5312 72.9249V119.759ZM35.8966 110.176L70.6621 117.458V74.4296L31.5589 65.5075L35.8966 110.176Z" fill="#D1D1D1"/>
<path d="M109.307 63.0439L71.5116 74.1257V118.501L106.858 110.654L109.307 63.0439Z" fill="white"/>
<path d="M70.578 119.665V73.4253L110.307 61.7734L107.754 111.407L70.578 119.665ZM72.4472 74.8276V117.328L105.965 109.887L108.302 64.3068L72.4472 74.8276Z" fill="#D1D1D1"/>
<path d="M109.292 63.2646L72.3677 73.1131L90.2739 91.0284L119.678 81.8058L109.292 63.2646Z" fill="white"/>
<path d="M90.0309 92.0892L70.578 72.6262L109.751 62.1748L121.057 82.344L90.0309 92.0892ZM74.1903 73.5983L90.5498 89.9578L118.299 81.2404L108.83 64.3482L74.1903 73.5992V73.5983Z" fill="#D1D1D1"/>
<path d="M108.835 64.3574L112.644 79.6042L90.4932 89.9231L118.323 81.2578L108.834 64.3565L108.835 64.3574ZM72.3759 74.1729V117.646L106.099 109.859L75.2509 113.579L72.3759 74.1729ZM108.086 63.2867L70.6383 53.7891L31.927 63.2538L72.1612 73.3598L108.086 63.2867Z" fill="#F5F5F5"/>
<path d="M72.1803 74.3273L71.9373 74.2661L31.7031 64.1618V62.342L70.6428 52.8252L111.708 63.24L72.1803 74.3264V74.3273ZM35.817 63.2638L72.1529 72.3923L104.465 63.3296L70.6336 54.7519L35.817 63.2638Z" fill="#D1D1D1"/>
<path d="M57.9577 62.6421C57.7123 62.6526 57.4727 62.5663 57.2904 62.4019C57.108 62.2374 56.9976 62.0079 56.9829 61.7628C56.9682 61.5176 57.0503 61.2766 57.2116 61.0914C57.3729 60.9063 57.6005 60.7919 57.8453 60.7729C59.4715 60.5719 61.0145 60.3527 62.4315 60.1142C62.6701 60.085 62.9108 60.1488 63.1036 60.2925C63.2963 60.4361 63.4263 60.6485 63.4666 60.8855C63.5068 61.1225 63.4541 61.3659 63.3196 61.5651C63.185 61.7643 62.9788 61.904 62.7439 61.9551C61.3041 62.1981 59.7337 62.4229 58.07 62.6284L57.9577 62.6421ZM67.1657 61.0488C66.9378 61.0475 66.7184 60.9631 66.5484 60.8113C66.3785 60.6595 66.2699 60.451 66.243 60.2247C66.216 59.9985 66.2727 59.7703 66.4022 59.5829C66.5317 59.3954 66.7253 59.2618 66.9464 59.2071C68.4181 58.8595 69.8629 58.4064 71.2695 57.8513C71.384 57.7991 71.508 57.7707 71.6338 57.7676C71.7596 57.7645 71.8848 57.7869 72.0018 57.8333C72.1188 57.8798 72.2252 57.9495 72.3146 58.0381C72.404 58.1267 72.4746 58.2324 72.5221 58.349C72.5696 58.4655 72.5931 58.5905 72.5912 58.7164C72.5892 58.8422 72.5619 58.9664 72.5108 59.0814C72.4597 59.1964 72.3858 59.3 72.2937 59.3858C72.2016 59.4716 72.0931 59.5379 71.9748 59.5807C70.4829 60.1702 68.9505 60.6514 67.3895 61.0205C67.3146 61.0388 67.2378 61.0479 67.1611 61.0479H67.1657V61.0488ZM75.5323 57.1734C75.3526 57.1733 75.1768 57.1214 75.0259 57.024C74.875 56.9265 74.7554 56.7876 74.6814 56.624C74.6073 56.4603 74.582 56.2788 74.6085 56.1011C74.635 55.9234 74.7121 55.7571 74.8306 55.6222C75.0363 55.392 75.208 55.1336 75.3404 54.8547C75.6947 54.1164 75.8831 53.3093 75.8922 52.4904C75.8922 52.3159 75.8831 52.1405 75.8639 51.9669C75.8474 51.8424 75.8561 51.7159 75.8893 51.5948C75.9226 51.4737 75.9797 51.3605 76.0575 51.2619C76.1352 51.1633 76.2319 51.0812 76.3418 51.0206C76.4517 50.9599 76.5727 50.9219 76.6976 50.9088C76.8225 50.8957 76.9487 50.9077 77.0689 50.9442C77.189 50.9806 77.3007 51.0408 77.3972 51.1211C77.4937 51.2014 77.5732 51.3003 77.6308 51.4118C77.6885 51.5233 77.7233 51.6453 77.7331 51.7705C77.7587 52.0098 77.7705 52.2501 77.7705 52.4904C77.7562 53.5781 77.5059 54.6497 77.0369 55.6313C76.8305 56.0726 76.5609 56.4818 76.2375 56.8464C76.1503 56.9483 76.0422 57.0303 75.9205 57.0867C75.7988 57.1431 75.6664 57.1727 75.5323 57.1734ZM75.0088 48.5364C74.8544 48.537 74.7022 48.4994 74.5659 48.4269C74.4296 48.3543 74.3134 48.2491 74.2277 48.1207C73.7524 47.4289 73.2617 46.7478 72.7559 46.078C72.3253 45.5102 71.9044 44.9351 71.4933 44.3531C71.3513 44.1498 71.2959 43.8985 71.3392 43.6543C71.3826 43.4102 71.5212 43.1932 71.7244 43.0512C71.9277 42.9093 72.1791 42.8538 72.4232 42.8972C72.6674 42.9405 72.8843 43.0791 73.0263 43.2824C73.4191 43.8488 73.8449 44.4134 74.256 44.9606C74.7749 45.6522 75.3075 46.363 75.789 47.0829C75.8826 47.2236 75.9364 47.387 75.9446 47.5558C75.9527 47.7246 75.9149 47.8925 75.8353 48.0415C75.7556 48.1906 75.637 48.3152 75.4921 48.4022C75.3472 48.4892 75.1814 48.5352 75.0124 48.5355H75.0088V48.5364ZM70.1101 40.6184C69.6935 40.6184 69.3272 40.3416 69.213 39.9405C68.9731 39.1158 68.85 38.2615 68.8476 37.4026C68.8521 36.5301 68.9764 35.6613 69.2176 34.8226C69.2927 34.5891 69.4554 34.3939 69.6714 34.2776C69.8874 34.1614 70.1399 34.1334 70.3762 34.1993C70.6124 34.2652 70.814 34.42 70.9386 34.6312C71.0632 34.8424 71.1013 35.0937 71.0447 35.3324C70.8506 36.0055 70.7501 36.7021 70.746 37.4026C70.7474 38.0879 70.8465 38.7696 71.0402 39.4271C71.0807 39.5687 71.0872 39.718 71.0591 39.8627C71.031 40.0073 70.969 40.1433 70.8784 40.2594C70.7877 40.3756 70.6708 40.4687 70.5373 40.531C70.4038 40.5934 70.2574 40.6234 70.1101 40.6184ZM72.1995 31.8544C72.0317 31.8495 71.8683 31.7995 71.7265 31.7096C71.5847 31.6198 71.4697 31.4934 71.3936 31.3437C71.3175 31.1941 71.2831 31.0267 71.2941 30.8592C71.305 30.6917 71.3609 30.5302 71.4558 30.3917C72.4122 29.0549 73.5301 27.8413 74.784 26.7785C74.9732 26.6466 75.2044 26.5893 75.4333 26.6176C75.6622 26.6459 75.8725 26.7578 76.0238 26.9318C76.1751 27.1058 76.2568 27.3296 76.2531 27.5602C76.2494 27.7908 76.1605 28.0118 76.0037 28.1809C74.8731 29.1441 73.8654 30.2428 73.0035 31.4524C72.9157 31.5789 72.7981 31.6818 72.6611 31.752C72.524 31.8221 72.3717 31.8573 72.2178 31.8544H72.1995ZM79.1775 25.7507C78.9717 25.7506 78.7718 25.6827 78.6086 25.5574C78.4455 25.4321 78.3282 25.2565 78.275 25.0578C78.2218 24.8591 78.2357 24.6484 78.3144 24.4583C78.3932 24.2683 78.5324 24.1095 78.7106 24.0067C80.1014 23.2153 81.5442 22.5191 83.0291 21.9228C83.2573 21.8383 83.5095 21.846 83.7321 21.9444C83.9547 22.0427 84.1302 22.2239 84.2214 22.4496C84.3126 22.6752 84.3122 22.9275 84.2205 23.1529C84.1287 23.3783 83.9527 23.559 83.7298 23.6568C82.3237 24.2209 80.9575 24.8799 79.6406 25.6292C79.5045 25.706 79.3519 25.748 79.1966 25.7507H79.1784H79.1775ZM87.7962 22.2033C87.5707 22.2039 87.3527 22.123 87.1822 21.9755C87.0117 21.828 86.9003 21.6238 86.8685 21.4006C86.8366 21.1774 86.8866 20.9502 87.009 20.761C87.1315 20.5717 87.3183 20.4331 87.5349 20.3706C89.0534 19.9313 90.5874 19.5476 92.1339 19.2204C92.3757 19.1659 92.6293 19.2097 92.8388 19.3421C93.0483 19.4746 93.1967 19.6848 93.2512 19.9266C93.3057 20.1684 93.2619 20.422 93.1295 20.6315C92.9971 20.8411 92.7868 20.9894 92.545 21.0439C91.0439 21.3598 89.5552 21.7322 88.0821 22.1603C87.9955 22.1856 87.9056 22.1983 87.8154 22.1978L87.7971 22.2033H87.7962ZM103.08 16.7108L96.5556 22.1704L94.5786 16.4258L103.08 16.7108Z" fill="#D1D1D1"/>
<path d="M30.3529 62.7314L16.8647 84.9471L57.5795 96.1631L71.9045 73.5245L30.3529 62.7314Z" fill="white"/>
<path d="M57.9998 97.2303L15.4241 85.5218L29.9135 61.6562L73.3818 72.9253L57.9998 97.2303ZM18.3083 84.3716L57.1629 95.0578L70.4327 74.0856L30.7924 63.8023L18.3083 84.3716Z" fill="#D1D1D1"/>
</svg>
`;
const PENDING_SHIPMENT_REFUND_WINDOW_MS = 2 * 60 * 60 * 1000;

function pickFirstParam(value?: string | string[]) {
  return Array.isArray(value) ? value[0] : value;
}

function formatPayableAmount(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toFixed(2);
  }

  if (typeof value !== 'string') {
    return '0.00';
  }

  const normalized = value
    .trim()
    .replace(/[,\s]/g, '')
    .replace(/[￥¥]/g, '')
    .replace(/元$/u, '');
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed.toFixed(2) : '0.00';
}

function isWechatPayCanceled(error: unknown) {
  return error instanceof Error && /用户已取消操作|支付已取消/u.test(error.message);
}

function getTabOrders(orders: OrderRecord[], tab: OrderTabKey) {
  const sortTimestamp = (order: OrderRecord) => {
    if (getDisplayOrderStatus(order) === 'pending-shipment') {
      return Date.parse(order.paidAt ?? order.updatedAt ?? order.createdAt);
    }

    return Date.parse(order.updatedAt ?? order.createdAt);
  };
  const sortedOrders = [...orders].sort((left, right) => sortTimestamp(right) - sortTimestamp(left));

  if (tab === 'all') {
    return sortedOrders;
  }

  return sortedOrders.filter((order) => {
    const displayStatus = getDisplayOrderStatus(order);

    if (tab === 'completed') {
      return displayStatus === 'completed';
    }

    return displayStatus === tab;
  });
}

function isFutureTime(value?: string) {
  if (!value) {
    return false;
  }

  const timestamp = Date.parse(value);
  return !Number.isNaN(timestamp) && timestamp > Date.now();
}

function resolveRefundDeadline(order: OrderRecord) {
  if (order.refundDeadlineAt) {
    return order.refundDeadlineAt;
  }

  if (!order.paidAt) {
    return undefined;
  }

  const paidAtTimestamp = Date.parse(order.paidAt);

  if (Number.isNaN(paidAtTimestamp)) {
    return undefined;
  }

  return new Date(paidAtTimestamp + PENDING_SHIPMENT_REFUND_WINDOW_MS).toISOString();
}

function MyOrdersEmptyState() {
  const { scaleSize } = useDesignScale();

  return (
    <View
      style={{
        minHeight: scaleSize(420),
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <SvgXml xml={ORDER_EMPTY_STATE_SVG} width={scaleSize(137)} height={scaleSize(137)} />
      <Text
        style={{
          marginTop: scaleSize(10),
          color: '#222222',
          fontSize: scaleSize(14),
          fontWeight: '400',
          textAlign: 'center',
        }}>
        暂无数据
      </Text>
    </View>
  );
}

export function MyOrdersScreen() {
  const router = useRouter();
  const safeBack = useSafeRouterBack('/mine');
  const params = useLocalSearchParams<{ tab?: string | string[] }>();
  const { scaleSize } = useDesignScale();
  const { orders, loading, errorMessage, refresh, payOrder, cancelOrder, requestRefund, confirmReceived, deleteOrder } =
    useOrders();
  const { showToast } = useTransientToast();
  useOrderStatusClock(orders.some((order) => order.status === 'pending-payment'));
  const initialTab = pickFirstParam(params.tab) as OrderTabKey | undefined;
  const [activeTab, setActiveTab] = useState<OrderTabKey>(initialTab ?? 'all');
  const [paymentOrder, setPaymentOrder] = useState<OrderRecord | null>(null);
  const [paymentSheetVisible, setPaymentSheetVisible] = useState(false);
  const [cancelOrderTarget, setCancelOrderTarget] = useState<OrderRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('暂时不需要这个商品');
  const [refundOrderTarget, setRefundOrderTarget] = useState<OrderRecord | null>(null);
  const [refundReason, setRefundReason] = useState('无法使用/少用/错用优惠券');
  const [refundSuccessVisible, setRefundSuccessVisible] = useState(false);
  const [confirmReceiveTarget, setConfirmReceiveTarget] = useState<OrderRecord | null>(null);
  const [deleteOrderTarget, setDeleteOrderTarget] = useState<OrderRecord | null>(null);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [sheetSubmitting, setSheetSubmitting] = useState(false);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const pendingSheetActionRef = useRef<(() => void) | null>(null);
  const loadMoreLockedRef = useRef(false);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (errorMessage) {
      showToast(errorMessage);
    }
  }, [errorMessage, showToast]);

  const counts = useMemo(
    () => ({
      all: orders.length,
      'pending-payment': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-payment').length,
      'pending-shipment': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-shipment').length,
      'pending-receive': orders.filter((order) => getDisplayOrderStatus(order) === 'pending-receive').length,
      completed: orders.filter((order) => getDisplayOrderStatus(order) === 'completed').length,
    }),
    [orders]
  );
  const visibleOrders = useMemo(() => getTabOrders(orders, activeTab), [activeTab, orders]);

  const handleChangeTab = (nextTab: OrderTabKey) => {
    setActiveTab(nextTab);
    // A status tab is also an explicit sync action, so recovered networks get fresh orders immediately.
    void refresh({ silent: true }).catch(() => undefined);
  };

  const handleRefresh = async () => {
    if (refreshing) {
      return;
    }

    try {
      setRefreshing(true);
      await refresh({ silent: true });
    } catch {
      // toast handled by hook error message effect
    } finally {
      setRefreshing(false);
    }
  };

  const handleMaybeLoadMore = async (offsetY: number, contentHeight: number, layoutHeight: number) => {
    const distanceToBottom = contentHeight - (offsetY + layoutHeight);

    if (distanceToBottom > scaleSize(80) || loadMoreLockedRef.current || refreshing || loadingMore || loading) {
      if (distanceToBottom > scaleSize(140)) {
        loadMoreLockedRef.current = false;
      }
      return;
    }

    loadMoreLockedRef.current = true;

    try {
      setLoadingMore(true);
      await refresh({ silent: true });
    } catch {
      // toast handled by hook error message effect
    } finally {
      setLoadingMore(false);
    }
  };

  const runPendingSheetAction = () => {
    const action = pendingSheetActionRef.current;
    pendingSheetActionRef.current = null;
    action?.();
  };

  const closePaymentSheet = () => {
    setPaymentSheetVisible(false);
  };

  const handlePaymentSheetAfterClose = () => {
    setPaymentOrder(null);
    runPendingSheetAction();
  };

  const closeCancelSheet = () => {
    if (!sheetSubmitting) {
      setCancelOrderTarget(null);
    }
  };

  const closeRefundSheet = () => {
    if (!sheetSubmitting) {
      setRefundOrderTarget(null);
    }
  };

  const closeConfirmReceiveSheet = () => {
    if (!sheetSubmitting) {
      setConfirmReceiveTarget(null);
    }
  };

  const closeDeleteSheet = () => {
    if (!deleteSubmitting) {
      setDeleteOrderTarget(null);
    }
  };

  const handleOpenDetail = (order: OrderRecord) => {
    const displayStatus = getDisplayOrderStatus(order);

    if (displayStatus === 'cancelled') {
      return;
    }

    router.push({
      pathname: '/order-detail',
      params: {
        orderId: order.orderId,
      },
    });
  };

  const handleConfirmReceive = async () => {
    if (!confirmReceiveTarget) {
      return;
    }

    const nextOrderId = confirmReceiveTarget.orderId;

    try {
      setSheetSubmitting(true);
      await confirmReceived(nextOrderId);
      pendingSheetActionRef.current = () => {
        router.push({
          pathname: '/order-review',
          params: {
            orderId: nextOrderId,
          },
        });
      };
      setConfirmReceiveTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '确认收货失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handlePayOrder = async () => {
    if (!paymentOrder) {
      return;
    }

    const nextOrderId = paymentOrder.orderId;

    try {
      setPaymentSubmitting(true);
      const nextOrder = await payOrder(nextOrderId);
      const nextStatus = Array.isArray(nextOrder) ? undefined : nextOrder?.status;
      pendingSheetActionRef.current = () => {
        void refresh({ silent: true }).catch(() => undefined);

        if (isPaymentConfirmedOrderStatus(nextStatus)) {
          showToast(getPaymentConfirmedMessage(nextStatus));
          setActiveTab(getOrderTabForStatus(nextStatus));
          return;
        }

        showToast('支付已发起，等待微信回调确认，当前仍为待支付');
        setActiveTab('pending-payment');
      };
      setPaymentSheetVisible(false);
    } catch (error) {
      if (isPendingPaymentOrderError(error)) {
        setPaymentSheetVisible(false);
        setActiveTab('pending-payment');
        if (!error.paymentCanceled) {
          showToast(error.message);
        }
        return;
      }

      if (isWechatPayCanceled(error)) {
        setPaymentSheetVisible(false);
        return;
      }

      showToast(error instanceof Error ? error.message : '支付失败，请稍后重试');
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelOrderTarget) {
      return;
    }

    const nextOrderId = cancelOrderTarget.orderId;

    try {
      setSheetSubmitting(true);
      const cancelledOrder = await cancelOrder(nextOrderId);
      if (!cancelledOrder || Array.isArray(cancelledOrder) || cancelledOrder.status !== 'cancelled') {
        throw new Error('取消订单失败，请稍后重试');
      }
      pendingSheetActionRef.current = () => {
        showToast('订单已取消');
        setActiveTab('all');
      };
      setCancelOrderTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '取消订单失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleRefundOrder = async () => {
    if (!refundOrderTarget) {
      return;
    }

    const nextOrderId = refundOrderTarget.orderId;

    try {
      setSheetSubmitting(true);
      await requestRefund(nextOrderId, refundReason);
      pendingSheetActionRef.current = () => {
        setRefundSuccessVisible(true);
        setActiveTab('all');
      };
      setRefundOrderTarget(null);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '退款申请失败，请稍后重试');
    } finally {
      setSheetSubmitting(false);
    }
  };

  const handleDeleteOrder = async () => {
    if (!deleteOrderTarget || deleteSubmitting) {
      return;
    }

    try {
      setDeleteSubmitting(true);
      await deleteOrder(deleteOrderTarget.orderId);
      setDeleteOrderTarget(null);
      showToast('订单已删除');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '删除订单失败，请稍后重试');
    } finally {
      setDeleteSubmitting(false);
    }
  };

  return (
    <>
      <MinePageShell
        title="我的订单"
        onBack={safeBack}
        bodyPaddingHorizontal={0}
        bodyPaddingTop={0}
        scrollable={false}>
        <View style={{ backgroundColor: '#F2F2F2', paddingHorizontal: scaleSize(20) }}>
          <OrderStatusTabs activeTab={activeTab} counts={counts} onChange={handleChangeTab} />
        </View>

        <ScrollView
          bounces
          alwaysBounceVertical
          showsVerticalScrollIndicator={false}
          style={{ flex: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void handleRefresh()}
              tintColor="#222222"
              colors={['#222222']}
              title={refreshing ? '正在更新订单' : undefined}
              titleColor="#777777"
            />
          }
          scrollEventThrottle={16}
          onScroll={(event) => {
            const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
            void handleMaybeLoadMore(contentOffset.y, contentSize.height, layoutMeasurement.height);
          }}
          contentContainerStyle={{
            paddingHorizontal: scaleSize(20),
            paddingTop: scaleSize(8),
            paddingBottom: scaleSize(28),
          }}>
          {visibleOrders.map((order) => (
            <OrderListCard
              key={order.orderId}
              order={order}
              onPress={() => handleOpenDetail(order)}
              onPay={() => {
                setPaymentOrder(order);
                setPaymentSheetVisible(true);
              }}
              onCancel={() => setCancelOrderTarget(order)}
              onRefund={() => setRefundOrderTarget(order)}
              onConfirmReceive={() => setConfirmReceiveTarget(order)}
              onViewLogistics={() =>
                router.push({
                  pathname: '/order-logistics-detail',
                  params: {
                    orderId: order.orderId,
                  },
                })
              }
              onReview={() =>
                router.push({
                  pathname: '/order-review',
                  params: {
                    orderId: order.orderId,
                  },
                })
              }
              onRebuy={() =>
                router.push({
                  pathname: '/order-confirm',
                  params: {
                    orderId: order.orderId,
                  },
                })
              }
              onDelete={() => setDeleteOrderTarget(order)}
            />
          ))}

          {!visibleOrders.length && !loading ? <MyOrdersEmptyState /> : null}

          {loadingMore && visibleOrders.length > 0 ? (
            <View
              style={{
                paddingTop: scaleSize(4),
                paddingBottom: scaleSize(6),
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: scaleSize(8),
              }}>
              <ActivityIndicator size="small" color="#222222" />
              <Text
                style={{
                  color: '#8A8A8A',
                  fontSize: scaleSize(12),
                }}>
                加载中...
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </MinePageShell>

      <PaymentSheet
        visible={paymentSheetVisible}
        order={paymentOrder}
        submitting={paymentSubmitting}
        onClose={closePaymentSheet}
        onAfterClose={handlePaymentSheetAfterClose}
        onConfirm={() => void handlePayOrder()}
      />

      <ReasonSelectionSheet
        visible={Boolean(cancelOrderTarget)}
        title="选择取消原因"
        reasons={['暂时不需要这个商品', '收货地址选择/填写有误', '商品规格/款式/数量错选']}
        selectedReason={cancelReason}
        confirmLabel="确认取消"
        submitting={sheetSubmitting}
        onSelectReason={setCancelReason}
        onClose={closeCancelSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleCancelOrder()}
      />

      <ReasonSelectionSheet
        visible={Boolean(refundOrderTarget)}
        title="选择退款原因"
        reasons={['无法使用/少用/错用优惠券', '没有运费险/七天无理由退货等保障', '其他']}
        selectedReason={refundReason}
        confirmLabel="确认退款"
        submitting={sheetSubmitting}
        onSelectReason={setRefundReason}
        onClose={closeRefundSheet}
        onAfterClose={runPendingSheetAction}
        onConfirm={() => void handleRefundOrder()}
      />

      <SingleActionSheet
        visible={refundSuccessVisible}
        title="退款成功"
        message="资金将于 1–3 个工作日原路退回原支付渠道"
        actionLabel="我知道了"
        actionVariant="outline"
        onClose={() => setRefundSuccessVisible(false)}
        onAfterClose={runPendingSheetAction}
        onAction={() => setRefundSuccessVisible(false)}
      />

      <SingleActionSheet
        visible={Boolean(confirmReceiveTarget)}
        title="包裹尚未签收，请谨慎收货"
        message="物流轨迹显示快递尚未签收，确定要收货吗"
        actionLabel="确认收货并评价"
        submitting={sheetSubmitting}
        onClose={closeConfirmReceiveSheet}
        onAfterClose={runPendingSheetAction}
        onAction={() => void handleConfirmReceive()}
      />

      <DeleteOrderSheet
        visible={Boolean(deleteOrderTarget)}
        title="确认删除订单？"
        message="删除后将无法恢复，确定要删除该订单吗？"
        submitting={deleteSubmitting}
        onClose={closeDeleteSheet}
        onConfirm={() => void handleDeleteOrder()}
      />
    </>
  );
}

function OrderListCard({
  order,
  onPress,
  onPay,
  onCancel,
  onRefund,
  onConfirmReceive,
  onViewLogistics,
  onReview,
  onRebuy,
  onDelete,
}: {
  order: OrderRecord;
  onPress: () => void;
  onPay: () => void;
  onCancel: () => void;
  onRefund: () => void;
  onConfirmReceive: () => void;
  onViewLogistics: () => void;
  onReview: () => void;
  onRebuy: () => void;
  onDelete: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const paymentCountdown = useCountdownLabel(order.paymentDeadlineAt);
  const displayStatus = getDisplayOrderStatus(order);
  const resolvedRefundDeadline = resolveRefundDeadline(order);
  const displayRefundCountdown = useCountdownLabel(resolvedRefundDeadline);
  const canRefundPendingShipment = displayStatus === 'pending-shipment' && isFutureTime(resolvedRefundDeadline);
  const banner =
    displayStatus === 'pending-payment'
      ? {
          text: '商品热销中，数量有限，请尽快支付哦～',
        }
      : displayStatus === 'pending-shipment'
        ? {
            primaryText: '定制中　正在为您加紧制作中',
            secondaryText: order.estimatedDeliveryText ?? '',
            icon: 'customizing-banner' as const,
          }
        : displayStatus === 'pending-receive'
          ? {
              primaryText: '已发货',
              secondaryText: order.estimatedDeliveryText ?? '',
              icon: 'delivered' as const,
            }
          : undefined;

  return (
    <OrderSectionCard
      style={{
        marginBottom: scaleSize(12),
        paddingTop: scaleSize(14),
        paddingBottom: scaleSize(14),
        paddingHorizontal: scaleSize(16),
      }}>
      <OrderProductHeader
        order={order}
        onPress={onPress}
        compact
        rightTopLabel={getOrderStatusLabel(displayStatus)}
        banner={banner}
        showRatingHint={displayStatus === 'completed'}
        bottomActions={
          displayStatus === 'pending-payment' ? (
            <>
              <OrderActionButton label="取消订单" width={88} onPress={onCancel} />
              <OrderPaymentCountdownButton countdown={paymentCountdown} onPress={onPay} />
            </>
          ) : displayStatus === 'pending-shipment' ? (
            <>
              {canRefundPendingShipment ? (
                <OrderCountdownActionButton label="申请退款" countdown={displayRefundCountdown} onPress={onRefund} />
              ) : null}
            </>
          ) : displayStatus === 'pending-receive' ? (
            <>
              <OrderActionButton label="查看物流" width={88} onPress={onViewLogistics} />
              <OrderActionButton label="确认收货" width={88} variant="filled" onPress={onConfirmReceive} />
            </>
          ) : displayStatus === 'completed' ? (
            order.review ? (
              <>
                <OrderActionButton label="删除订单" width={88} onPress={onDelete} />
                <OrderActionButton label="再买一单" width={88} onPress={onRebuy} />
              </>
            ) : (
              <>
                <OrderActionButton label="删除订单" width={88} onPress={onDelete} />
                {/* TODO: 评价功能暂时下线，隐藏入口 */}
                {/* <OrderActionButton label="去评价" width={88} onPress={onReview} /> */}
              </>
            )
          ) : canDeleteOrderByStatus(displayStatus) ? (
            <>
              <OrderActionButton label="删除订单" width={88} onPress={onDelete} />
              <OrderActionButton label="再次购买" width={88} variant="filled" onPress={onRebuy} />
            </>
          ) : null
        }
      />
    </OrderSectionCard>
  );
}

function PaymentSheet({
  visible,
  order,
  submitting = false,
  onClose,
  onAfterClose,
  onConfirm,
}: {
  visible: boolean;
  order: OrderRecord | null;
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const payableAmountText = formatPayableAmount(order?.payableAmount);

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      closeDisabled={false}
      bodyTopSpacing={scaleSize(10)}
      overlayColor="#8E8E8E"
      overlayOpacity={0.42}
      contentStyle={{ backgroundColor: '#F2F2F2' }}
      sheetStyle={{ backgroundColor: '#F2F2F2' }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
          <Text
            style={{
              color: '#222222',
              fontSize: scaleSize(24),
              fontWeight: '700',
              includeFontPadding: false,
            }}>
            ¥
          </Text>
          <Text
            style={{
              marginLeft: scaleSize(2),
              color: '#222222',
              fontSize: scaleSize(44),
              fontWeight: '700',
              includeFontPadding: false,
            }}>
            {payableAmountText}
          </Text>
        </View>
      </View>

      <OrderSectionCard
        elevated={false}
        style={{
          marginTop: scaleSize(22),
          paddingTop: scaleSize(2),
          paddingBottom: scaleSize(2),
          backgroundColor: '#FFFFFF',
        }}>
        <OrderPaymentRow selected />
      </OrderSectionCard>

      <OrderSheetButton
        label="立即支付"
        loading={submitting}
        loadingLabel="支付中..."
        onPress={onConfirm}
        style={{ marginTop: scaleSize(26) }}
      />
    </OrderSheetContainer>
  );
}

function ReasonSelectionSheet({
  visible,
  title,
  reasons,
  selectedReason,
  confirmLabel,
  submitting = false,
  onSelectReason,
  onClose,
  onAfterClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  reasons: string[];
  selectedReason: string;
  confirmLabel: string;
  submitting?: boolean;
  onSelectReason: (reason: string) => void;
  onClose: () => void;
  onAfterClose?: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}
      bodyTopSpacing={scaleSize(38)}
      overlayColor="#8E8E8E"
      overlayOpacity={0.42}
      contentStyle={{
        backgroundColor: '#F7F7F7',
        paddingTop: scaleSize(22),
        paddingHorizontal: scaleSize(20),
      }}
      sheetStyle={{ backgroundColor: '#F7F7F7' }}>
      <View style={{ gap: scaleSize(12) }}>
        {reasons.map((reason) => (
          <OrderSelectionRow
            key={reason}
            label={reason}
            selected={selectedReason === reason}
            onPress={() => {
              if (!submitting) {
                onSelectReason(reason);
              }
            }}
          />
        ))}
      </View>

      <OrderSheetDualActions
        cancelLabel="我在想想"
        confirmLabel={confirmLabel}
        disabled={submitting}
        confirmLoading={submitting}
        confirmLoadingLabel="处理中..."
        marginTop={scaleSize(60)}
        onCancel={onClose}
        onConfirm={onConfirm}
      />
    </OrderSheetContainer>
  );
}

function SingleActionSheet({
  visible,
  title,
  message,
  actionLabel,
  actionVariant = 'filled',
  submitting = false,
  onClose,
  onAfterClose,
  onAction,
}: {
  visible: boolean;
  title: string;
  message: string;
  actionLabel: string;
  actionVariant?: 'filled' | 'outline';
  submitting?: boolean;
  onClose: () => void;
  onAfterClose?: () => void;
  onAction: () => void;
}) {
  const { scaleSize } = useDesignScale();
  const success = title.includes('成功');
  const messageInset = success ? scaleSize(20) : 0;
  const bodyTopSpacing = success ? scaleSize(28) : scaleSize(16);
  const actionTopSpacing = success ? scaleSize(44) : scaleSize(60);

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      onAfterClose={onAfterClose}
      title={title}
      closeDisabled={submitting}
      bodyTopSpacing={bodyTopSpacing}
      closeIconPlacement="topRight"
      titleAlign="center"
      titleHorizontalInset={20}
      contentStyle={{
        paddingTop: scaleSize(40),
        paddingHorizontal: scaleSize(20),
      }}>
      <Text
        style={{
          marginHorizontal: messageInset,
          textAlign: 'center',
          color: '#222222',
          fontSize: scaleSize(16),
          fontWeight: '400',
          includeFontPadding: false,
        }}>
        {message}
      </Text>

      <OrderSheetButton
        label={actionLabel}
        disabled={submitting}
        loading={submitting}
        loadingLabel="处理中..."
        onPress={onAction}
        variant={actionVariant}
        style={{ marginTop: actionTopSpacing }}
        textStyle={{ fontSize: scaleSize(16), fontWeight: '500' }}
      />
    </OrderSheetContainer>
  );
}

function DeleteOrderSheet({
  visible,
  title,
  message,
  submitting = false,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  title: string;
  message: string;
  submitting?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const { scaleSize } = useDesignScale();

  return (
    <OrderSheetContainer
      visible={visible}
      onClose={onClose}
      title={title}
      closeDisabled={submitting}
      bodyTopSpacing={scaleSize(24)}
      closeIconPlacement="topRight"
      titleAlign="center"
      titleHorizontalInset={20}
      contentStyle={{
        paddingTop: scaleSize(34),
        paddingHorizontal: scaleSize(20),
      }}>
      <Text
        style={{
          color: '#222222',
          fontSize: scaleSize(16),
          fontWeight: '400',
          textAlign: 'center',
          includeFontPadding: false,
        }}>
        {message}
      </Text>

      <OrderSheetDualActions
        cancelLabel="取消"
        confirmLabel="确认删除"
        disabled={submitting}
        confirmLoading={submitting}
        confirmLoadingLabel="删除中..."
        marginTop={scaleSize(38)}
        onCancel={onClose}
        onConfirm={onConfirm}
      />
    </OrderSheetContainer>
  );
}
