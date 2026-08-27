export type FactoryCompositeStatus = 'idle' | 'generating' | 'ready' | 'failed';

export type FactoryCompositeJobState = {
  status: FactoryCompositeStatus;
  uri?: string;
  error?: string;
};
